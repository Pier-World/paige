"""When a venture manager last raised, and when it is likely to raise next.

A raise is the first sale (or first filing) of one of the manager's main funds. Parallel, feeder, co-invest
and annex vehicles are not raises of their own, and funds that start within RAISE_MERGE_DAYS of each other
(a flagship and its opportunity fund, say) count as one raise.

The next raise is the last raise plus an expected gap. The gap shrinks the manager's own median gap
towards the typical gap for its next fund number, weighted by how many gaps it has shown:

    expected = (own_median * n + typical[next_number] * PRIOR_WEIGHT) / (n + PRIOR_WEIGHT)

A manager with one raise gets the typical gap alone. The window around the estimate comes from a backtest
on every manager's own history (predict each gap from the ones before it, keep the 25th to 75th percentile
of the relative error), so it is about as wide as half of past misses. Nothing here is tuned by hand: the
typical gaps and the window are measured from the funds passed in.
"""
import collections
import statistics
from datetime import date, timedelta

RAISE_MERGE_DAYS = 180
PRIOR_WEIGHT = 1.0  # backtested: 0.5 to 1 gave the lowest error; 1 keeps one-off gaps from dominating
MAIN_ROLES = (None, 'main')
DAYS_PER_MONTH = 30.44
MAX_TRANSITION = 4  # Fund IV onwards behave alike


def raise_dates(funds):
    """Distinct raise start dates for one manager's funds, oldest first."""
    starts = {}
    for f in funds:
        if f.get('vehicle_role') not in MAIN_ROLES:
            continue
        d = fund_start(f)
        if not d:
            continue
        key = f.get('program_key') or f.get('cik')
        starts[key] = min(starts.get(key, d), d)
    events = []
    for d in sorted(date.fromisoformat(x[:10]) for x in starts.values()):
        if events and (d - events[-1]).days < RAISE_MERGE_DAYS:
            continue
        events.append(d)
    return events


def gaps_in_months(events):
    return [(b - a).days / DAYS_PER_MONTH for a, b in zip(events, events[1:])]


def transition(n_raises):
    """Which gap comes next: after one raise it is the Fund I to II gap (1), capped at MAX_TRANSITION."""
    return min(max(n_raises, 1), MAX_TRANSITION)


def typical_gaps(all_events):
    """Median gap and quartiles for each transition, measured across every manager."""
    by = collections.defaultdict(list)
    for events in all_events:
        for i, g in enumerate(gaps_in_months(events), start=1):
            by[transition(i)].append(g)
    return {t: {'median': statistics.median(g), 'q1': statistics.quantiles(g, n=4)[0], 'q3': statistics.quantiles(g, n=4)[2], 'n': len(g)}
            for t, g in by.items() if len(g) >= 4}


def typical_for(typical, n_raises):
    """The measured typical gap for this position, or the nearest position that has enough data."""
    t = transition(n_raises)
    return typical[min(typical, key=lambda k: (abs(k - t), -k))]


def expected_gap(own_gaps, typical, n_raises):
    prior = typical_for(typical, n_raises)['median']
    if not own_gaps:
        return prior
    n = len(own_gaps)
    return (statistics.median(own_gaps) * n + prior * PRIOR_WEIGHT) / (n + PRIOR_WEIGHT)


def backtest(all_events, typical):
    """Relative error quartiles of expected_gap, by how many past gaps the manager had (1, 2, 3+)."""
    errors = collections.defaultdict(list)
    for events in all_events:
        gaps = gaps_in_months(events)
        for t in range(1, len(gaps)):
            predicted = expected_gap(gaps[:t], typical, t + 1)
            errors[min(t, 3)].append((gaps[t] - predicted) / predicted)
    return {k: {'q1': statistics.quantiles(v, n=4)[0], 'q3': statistics.quantiles(v, n=4)[2], 'n': len(v)}
            for k, v in errors.items() if len(v) >= 4}


def add_months(d, months):
    return d + timedelta(days=round(months * DAYS_PER_MONTH))


def fund_start(f):
    candidates = [d for d in (f.get('date_of_first_sale'), f.get('first_filed_on')) if d]
    return min(candidates) if candidates else None


def latest_fund(funds):
    """The main fund that opened the manager's latest raise (the biggest one, when several opened together)."""
    main = [f for f in funds if f.get('vehicle_role') in MAIN_ROLES and fund_start(f)]
    if not main:
        return None
    last = date.fromisoformat(max(fund_start(f) for f in main)[:10])
    same_raise = [f for f in main if (last - date.fromisoformat(fund_start(f)[:10])).days < RAISE_MERGE_DAYS]
    return max(same_raise, key=lambda f: (f.get('offering_amount') or 0, fund_start(f)))


def latest_fund_number(funds):
    numbers = [f['fund_number'] for f in funds if f.get('fund_number') and f.get('vehicle_role') in MAIN_ROLES]
    return max(numbers) if numbers else None


def predict(events, typical, spread, fund_number=None):
    """Next-raise estimate for one manager, or None without a dated raise.

    fund_number is the highest number among its funds ("Fund V" is 5): history before 2008 is not in the
    data, so a manager on Fund V with one tracked raise is on its fifth gap, not its first."""
    if not events:
        return None
    gaps = gaps_in_months(events)
    position = max(len(events), fund_number or 0)
    gap = expected_gap(gaps, typical, position)
    if gaps:
        band = spread[min(spread, key=lambda k: abs(k - min(len(gaps), 3)))]
        low, high = gap * (1 + band['q1']), gap * (1 + band['q3'])
        basis = 'own_history'
    else:
        t = typical_for(typical, position)
        low, high = t['q1'], t['q3']
        basis = 'typical_next_fund'
    last = events[-1]
    return {
        'raise_dates': [d.isoformat() for d in events],
        'typical_gap_months': round(gap, 1),
        'next_raise_from': add_months(last, low).isoformat(),
        'next_raise_to': add_months(last, high).isoformat(),
        'next_raise_basis': basis,
    }


def with_reported(events, reported):
    """Add a raise a list reports (a fund vintage, so only its year is known) when its year is after every tracked raise."""
    if reported and (not events or reported.year > events[-1].year):
        return [*events, reported]
    return events


def model(funds_by_firm, reported_by_firm=None):
    """Fit on tracked funds, then predict every manager, adding newer raises that outside lists report.

    Returns (predictions by firm_key, summary of the fit)."""
    tracked = {k: raise_dates(fs) for k, fs in funds_by_firm.items()}
    typical = typical_gaps(tracked.values())
    spread = backtest(tracked.values(), typical)
    reported_by_firm = reported_by_firm or {}
    predictions = {}
    for k in set(tracked) | set(reported_by_firm):
        events = with_reported(tracked.get(k, []), reported_by_firm.get(k))
        p = predict(events, typical, spread, latest_fund_number(funds_by_firm.get(k, [])))
        if p:
            if k not in tracked or events[-1] not in tracked[k]:
                p['next_raise_basis'] = 'list_reported' if k in tracked and tracked[k] else 'list_only'
            predictions[k] = p
    return predictions, {'typical_gap_months': typical, 'window_relative_error': spread}
