"""Smoke tests for the driver profiles API.

Start the server first (npm run seed && npm start), then run: python test_api.py
Exits non-zero if any check fails.
"""
import json
import sys
import urllib.error
import urllib.request

BASE_URL = 'http://localhost:3000/api'
failures = []


def get(path):
    with urllib.request.urlopen(f'{BASE_URL}{path}') as resp:
        return json.loads(resp.read().decode('utf-8'))


def check(name, condition, detail=''):
    print(f"{'PASS' if condition else 'FAIL'}  {name}{'  - ' + detail if detail else ''}")
    if not condition:
        failures.append(name)


# Test 1: list all drivers
drivers = get('/drivers')
check('driver list is non-empty', isinstance(drivers, list) and len(drivers) > 0, f'{len(drivers)} drivers')

# Test 2: lookup by three-letter code, case-insensitive
ver = get('/drivers/ver')
check('code lookup VER', ver.get('familyName') == 'Verstappen', f"{ver.get('givenName')} {ver.get('familyName')} - {ver.get('team')}")

# Test 3: lookup by driverId
ant = get('/drivers/antonelli')
check('driverId lookup antonelli', ant.get('familyName') == 'Antonelli',
      f"Wins: {ant.get('careerWins')}, Podiums: {ant.get('careerPodiums')}")

# Test 4: unknown driver returns 404
try:
    urllib.request.urlopen(f'{BASE_URL}/drivers/unknown_driver')
    check('unknown driver returns 404', False, 'got a 2xx response')
except urllib.error.HTTPError as e:
    check('unknown driver returns 404', e.code == 404, f'status {e.code}')

if failures:
    print(f"\n{len(failures)} check(s) failed: {', '.join(failures)}")
    sys.exit(1)
print('\nAll API tests passed!')
