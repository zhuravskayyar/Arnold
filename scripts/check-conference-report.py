#!/usr/bin/env python3
"""Offline contract test; no credentials, network or fabricated live reports."""
import json,subprocess,sys
from pathlib import Path
cli=Path(__file__).with_name('conference-report.py')
base=dict(job='12345678-0000-0000-0000-123456789abc',role='noks',stage='meeting',status='running',sourceKey='handoff-1',publicText='Я перевірю межу між двома етапами.')
def run(obj,*extra):
    return subprocess.run([sys.executable,str(cli),*extra],input=json.dumps(obj,ensure_ascii=False),text=True,capture_output=True)
p=run(base);assert p.returncode==0,p.stderr
v=json.loads(p.stdout);assert set(v)=={'action','id','role','stage','status','detail','requestId'} and v['detail']==base['publicText'] and v['action']=='report'
assert run(base).stdout==p.stdout
assert json.loads(run({**base,'publicText':'Виправлене формулювання.'}).stdout)['requestId']==v['requestId'] # server rejects different body on same key
for change in ({'role':'ghost'},{'publicText':' x'},{'publicText':'а'*421},{'publicText':'💬'*211},{'stage':'thinking'},{'status':'pretend'},{'sourceKey':'bad ref'},{'job':'123'},{'token':'dummy-secret'},{'secret':'test'}):
    p=run({**base,**change});assert p.returncode!=0 and 'dummy-secret' not in p.stderr+p.stdout
assert run(base,'--send-text').returncode!=0
print('PASS: offline conference envelope, stable idempotency, exact public text, 11 invalid cases, no network.')
