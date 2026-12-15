"""D12: deterministic capacity worksheet. No network, billing or mutation.
All numbers are nonnegative integer bytes. Physical size already includes indexes.
"""
from datetime import datetime, timezone, timedelta
import re

MB = 1_000_000
PROVIDERS = ('d1', 'supabase', 'turso')
COSTS = ('physical', 'growth', 'delta', 'temporary', 'wal', 'restore', 'other_account_usage')
LIMITS = ('database_limit', 'account_limit')


def require(condition):
    if not condition:
        raise ValueError('Missing or invalid private capacity evidence')


def evaluate_capacity(document, candidate, now=None):
    """Independent private evidence required. Never infer zero costs for omitted terms."""
    now = now or datetime.now(timezone.utc)
    require(isinstance(document, dict) and document.get('revision') == 'peak-storage-v1')
    require(re.fullmatch('[0-9a-f]{64}',candidate) and document.get('candidate_artifact_sha256') == candidate)
    stamp = document.get('measured_at')
    require(isinstance(stamp,str) and stamp.endswith('Z'))
    measured = datetime.fromisoformat(stamp[:-1]+'+00:00')
    require(timedelta(0) <= now-measured <= timedelta(hours=24))
    providers = document.get('providers')
    require(isinstance(providers,dict) and set(providers)==set(PROVIDERS))
    result = {}
    for name in PROVIDERS:
        item = providers[name]
        require(isinstance(item,dict) and item.get('units')=='bytes' and item.get('quota_verified') is True)
        for key in COSTS+LIMITS:
            value=item.get(key)
            require(type(value) is int and 0<=value<=2**53-1)
        require(item['physical']>0 and item['database_limit']>0 and item['account_limit']>0)
        require(isinstance(item.get('measurement_basis'),str) and item['measurement_basis'].strip())
        steady=item['physical']+item['growth']
        peak=steady+sum(item[k] for k in ('delta','temporary','wal','restore'))
        account_peak=peak+item['other_account_usage']
        # Never assume the entire advertised quota can be safely used. A tighter
        # real limit wins. The provisional 400/450 thresholds apply to D1 and PG.
        ceiling=min(item['database_limit'],item['account_limit']-item['other_account_usage'])
        stop=peak>=ceiling or (name!='turso' and peak>=450*MB)
        warning=name!='turso' and peak>=400*MB
        if name=='d1' and account_peak*10>item['account_limit']*7:
            stop=True
        result[name]={'steady_bytes':steady,'peak_bytes':peak,'account_peak_bytes':account_peak,
                      'stop_growth':stop,'warning':warning,'fits':not stop and not warning and steady<=350*MB}
    return result


def verify_capacity(document, candidate, now=None):
    result=evaluate_capacity(document,candidate,now)
    if not all(item['fits'] for item in result.values()):
        raise ValueError('Storage plan outside operating reserve')
    return result
