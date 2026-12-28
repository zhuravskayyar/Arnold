#!/usr/bin/env python3
"""Read or update private Arnold HQ through Sites service access, token only via stdin."""
import json,sys,urllib.request,urllib.error
raw=json.loads(sys.stdin.readline())
token=raw.get('token')
if not isinstance(token,str) or not token:raise SystemExit('Missing Sites service token')
mode=raw.get('mode','state')
if mode not in ('state','bridge'):raise SystemExit('Unknown mode')
prefix='https://arnold-hq-yara.feistypatio4.chatgpt.site'
body=None if mode=='state' else json.dumps(raw.get('body',{}),ensure_ascii=False).encode()
request=urllib.request.Request(prefix+('/api/office' if mode=='state' else '/api/bridge'),data=body,headers={'OAI-Sites-Authorization':'Bearer '+token,'Accept':'application/json',**({'Content-Type':'application/json'} if body else {})},method='GET' if mode=='state' else 'POST')
try:
 with urllib.request.urlopen(request,timeout=25) as result:
  data=result.read(1048577)
  if len(data)>1048576:raise SystemExit('Response too large')
  print(json.dumps({'http':result.status,'data':json.loads(data)},ensure_ascii=False))
except urllib.error.HTTPError as error:
 data=error.read(64000)
 try:msg=json.loads(data)
 except Exception:msg={'error':'Non-JSON response'}
 print(json.dumps({'http':error.code,'data':msg},ensure_ascii=False))
