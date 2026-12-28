#!/usr/bin/env python3
"""Prepare one real, attributable conference note for the existing HQ bridge.

Default: offline, stdout is the report JSON only. --send-text: forward the same
report via hq-bridge.py, with an ephemeral owner-private bearer on stdin only.
This tool does not invent a speaker, generate lines, poll or schedule work.
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

ROLES = {'arnold', 'taras', 'mira', 'noks', 'bit', 'sova', 'leia'}
STAGES = {'meeting', 'work', 'review'}
STATES = {'running', 'needs_attention', 'done', 'failed'}
ID = re.compile(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\Z')
REF = re.compile(r'[A-Za-z0-9._:-]{1,80}\Z')

def prepare(x):
    if not isinstance(x,dict) or set(x) - {'job','role','stage','status','sourceKey','publicText','token'}:
        raise ValueError('unknown/missing envelope')
    job,role,stage,status,ref,text = [x.get(k) for k in ('job','role','stage','status','sourceKey','publicText')]
    if not all(isinstance(z,str) for z in (job,role,stage,status,ref,text)):
        raise ValueError('all report fields are required strings')
    if not ID.fullmatch(job) or role not in ROLES or stage not in STAGES or status not in STATES or not REF.fullmatch(ref):
        raise ValueError('invalid report identity, phase or status')
    # Compact natural speech. Do not truncate or paraphrase an author's words.
    if text != text.strip() or not text or len(text.encode('utf-16-le')) // 2 > 420 or any(ord(c)<32 for c in text):
        raise ValueError('ask the author for one public line, up to 420 UTF-16 units')
    return {'action':'report','id':job,'role':role,'stage':stage,'status':status,'detail':text,
            'requestId':f'conf.v1:{role}:{ref}'}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--send-text',action='store_true');args=p.parse_args()
    line=sys.stdin.buffer.readline(32769)
    if not line or len(line)>32768: raise ValueError('missing or oversized input')
    x=json.loads(line); body=prepare(x)
    if not args.send_text:
        if 'token' in x: raise ValueError('offline preparation does not need a token')
        print(json.dumps(body,ensure_ascii=False));return
    token=x.get('token')
    if not isinstance(token,str) or not token: raise ValueError('ephemeral token on stdin required')
    # Use the same fixed owner-private bridge as standard reports. Never echo
    # its response body on failure: it might include another worker's text.
    proc=subprocess.run([sys.executable,str(Path(__file__).with_name('hq-bridge.py'))],
                        input=json.dumps({'token':token,'mode':'bridge','body':body}),text=True,
                        encoding='utf-8',capture_output=True,timeout=32,check=False)
    if proc.returncode: raise RuntimeError('bridge transport failed; reconcile original key')
    out=json.loads(proc.stdout); data=out.get('data',{}); mid=data.get('messageId')
    if out.get('http') not in (200,201) or data.get('ok') is not True or not isinstance(mid,str) or not ID.fullmatch(mid):
        raise RuntimeError('bridge did not confirm report; reconcile original key')
    print(json.dumps({'messageId':mid,'requestId':body['requestId'],'replayed':data.get('replayed') is True}))

if __name__=='__main__':
    try: main()
    except (ValueError,TypeError,RuntimeError,subprocess.TimeoutExpired,OSError) as exc:
        # Do not log input, secrets or an arbitrary upstream response.
        print('conference-report: '+(str(exc) if type(exc) in (ValueError,RuntimeError) else 'invalid input or transport error'),file=sys.stderr)
        sys.exit(1)
