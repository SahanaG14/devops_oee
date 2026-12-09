import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SERVICE = 'srv-dcbcj8flk1mc73d3hfdg'
API = 'https://api.render.com/v1/services/' + SERVICE
key = os.environ.get('RENDER_API_KEY')
if not key:
    sys.exit('Render API key is unavailable.')

def api(path):
    req = urllib.request.Request(API + path, headers={'Authorization': 'Bearer ' + key, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        sys.exit('Render API request failed with HTTP ' + str(exc.code))
    except Exception as exc:
        sys.exit('Render API request failed: ' + type(exc).__name__)

def deployments():
    data = api('/deploys?limit=100')
    if not isinstance(data, list):
        sys.exit('Unexpected Render deploy list response.')
    return [item['deploy'] for item in data if isinstance(item, dict) and isinstance(item.get('deploy'), dict)]

service = api('')
if service.get('id') != SERVICE:
    sys.exit('Render API did not return the expected service.')
before = deployments()
print('Render API authentication and deployment read access verified.', flush=True)
if len(sys.argv) > 1 and sys.argv[1] == '--verify-only':
    sys.exit(0)
commit = os.environ.get('CI_COMMIT_SHA', '')
hook = os.environ.get('RENDER_DEPLOY_HOOK', '')
parts = urllib.parse.urlsplit(hook)
if not re.fullmatch(r'[0-9a-f]{40}', commit) or parts.scheme != 'https' or parts.hostname != 'api.render.com' or parts.path != '/deploy/' + SERVICE:
    sys.exit('Invalid deployment input; no request was sent.')
old_ids = {d.get('id') for d in before}
query = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True) if k != 'ref']
url = urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, urllib.parse.urlencode(query + [('ref', commit)]), ''))
try:
    with urllib.request.urlopen(urllib.request.Request(url, data=b'', method='POST'), timeout=30) as response:
        status = response.status
        body = response.read()
except Exception as exc:
    sys.exit('Render hook request failed or outcome is unknown; do not retry blindly: ' + type(exc).__name__)
print('Render hook HTTP status:', status, flush=True)
if status not in (200, 202):
    sys.exit('Render did not accept the deploy request.')
deploy_id = None
if body:
    try:
        result = json.loads(body)
        deploy_id = (result.get('deploy') or {}).get('id')
    except (ValueError, AttributeError):
        print('Hook response was not JSON; checking Render deployment records.', flush=True)
print('Render accepted the request; waiting for the corresponding deploy to become live.', flush=True)
deadline = time.monotonic() + 1200
while time.monotonic() < deadline:
    candidates = deployments()
    if deploy_id:
        matches = [d for d in candidates if d.get('id') == deploy_id]
    else:
        matches = [d for d in candidates if d.get('id') not in old_ids and d.get('trigger') == 'deploy_hook' and (d.get('commit') or {}).get('id') == commit]
        if len(matches) > 1:
            sys.exit('Multiple matching deploys found; cannot verify which request completed.')
    if matches:
        dep = matches[0]
        if (dep.get('commit') or {}).get('id') != commit:
            sys.exit('Render deploy commit does not match the workflow commit.')
        state = dep.get('status')
        print('Render deployment status:', state, flush=True)
        if state == 'live':
            with urllib.request.urlopen('https://devops-oee.onrender.com/', timeout=90) as page:
                if page.status != 200:
                    sys.exit('Live website did not return HTTP 200.')
                print('Verified deployment is live and website returned HTTP 200.')
            sys.exit(0)
        if state in ('build_failed', 'update_failed', 'canceled', 'pre_deploy_failed', 'deactivated'):
            sys.exit('Render deployment did not become live: ' + str(state))
    time.sleep(15)
sys.exit('Render deployment was not verified before the timeout; do not retry blindly.')
