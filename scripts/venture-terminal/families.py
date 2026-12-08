"""Join firm keys that are one firm filing under several names.

Form D is filed per fund, and large managers file each program under its own name and GP entity
("Sequoia Capital China Growth", "Sequoia Capital U.S. Venture", "Kleiner Perkins Select"). The name key keeps
those apart. Two keys are joined when the evidence says they are one manager:

1. One key is the other's leading words (the base name: "kleiner perkins" < "kleiner perkins select"), and
   - they share at least two named people, or
   - one side lists no people at all (only GP entities) and both are in the same city, with a base name of
     at least MIN_BASE_LETTERS letters.
2. Their names share a distinctive word, both are in the same state or country, and they share at least
   MIN_SHARED_PEOPLE named people making up at least half of the smaller side's people ("Founders Fund Growth"
   and "The Founders Fund IX Management").

Either way the join is refused when the fund sequences clash: the same numbered program started years apart on
the two sides (two different "Alpha Fund III"s are two managers). Sleeves of one fund filed under different names
("General Catalyst Partners X" and "... X - Early Venture") start within months of each other and do not clash.
"""
import collections
import re
from datetime import date

ADMIN = (r'\b(gp|general partners?|general partner|management|manager|managers|managing member|mgmt|ultimate|holdings?|'
         r'group|advisors?|advisers?|associates|affiliates?)\b')
NOT_A_PERSON = re.compile(r'\b(l\.?p|llc|l\.l\.c|ltd|limited|inc|gp|management|partners?|fund|capital|ventures?|'
                          r'holdings?|trust|company|corp|gmbh|s\.?a\.?r\.?l)\b', re.I)
NAME_SUFFIX = r'\b(jr|sr|ii|iii|iv|phd|md|esq|cfa)\b'
MIN_BASE_LETTERS = 5
MIN_SHARED_PEOPLE = 3
# A person on more firms than this is a fund administrator or a lawyer, not evidence of one manager.
MAX_FIRMS_PER_PERSON = 25
# One numbered program starting further apart than this on two sides is two different funds with one number.
SEQUENCE_CLASH_DAYS = 730


def person_key(name):
    """'Peter H. Fenton' and 'PETER FENTON' are one person: first and last name, initials and suffixes dropped."""
    if not name or NOT_A_PERSON.search(name):
        return None
    if ',' in name:  # "Fenton, Peter H."
        last, _, first = name.partition(',')
        name = f'{first} {last}'
    words = [w for w in re.sub(NAME_SUFFIX, ' ', re.sub(r"[^a-z ]", ' ', name.lower())).split() if len(w) > 1]
    return f'{words[0]} {words[-1]}' if len(words) >= 2 else None


class Joiner:
    def __init__(self, keys):
        self.parent = {k: k for k in keys}

    def find(self, k):
        while self.parent[k] != k:
            self.parent[k] = self.parent[self.parent[k]]
            k = self.parent[k]
        return k

    def union(self, a, b):
        a, b = self.find(a), self.find(b)
        if a != b:
            self.parent[b] = a


def profiles(by_key, brand_words):
    """Per key: named people, distinctive name words, city, state, and numbered programs."""
    out = {}
    for key, rs in by_key.items():
        latest = max(rs, key=lambda r: r.get('latest_filed_on') or '')
        out[key] = {
            'people': {p for r in rs for p in map(person_key, r.get('managers') or []) if p},
            'words': {w for r in rs for n in (r.get('manager_firm'), r.get('family_name')) if n for w in brand_words(n)},
            'city': (latest.get('city') or '').strip().lower() or None,
            'state': latest.get('state_or_country'),
            'programs': program_starts(rs),
            'funds': len(rs),
        }
    return out


def program_starts(rs):
    """Numbered program -> the earliest date it was seen."""
    starts = {}
    for r in rs:
        when = min(d for d in (r.get('date_of_first_sale'), r.get('first_filed_on'), '9999') if d)
        if r.get('fund_number') is not None and when != '9999':
            starts[r['program_key']] = min(starts.get(r['program_key'], when), when)
    return starts


def clashes(a, b):
    """True when a program number appears on both sides with starts too far apart to be one fund."""
    for key in a.keys() & b.keys():
        if abs((date.fromisoformat(a[key][:10]) - date.fromisoformat(b[key][:10])).days) > SEQUENCE_CLASH_DAYS:
            return True
    return False


def is_prefix(short, long):
    s, l = short.split(), long.split()
    return len(s) < len(l) and l[:len(s)] == s


def same_manager_by_base(a, b, pa, pb):
    """Rule 1: a is b's base name."""
    shared = len(pa['people'] & pb['people'])
    if shared >= 2:
        return True
    entity_only = not pa['people'] or not pb['people']  # one side names only GP entities: nothing to compare
    return entity_only and pa['city'] and pa['city'] == pb['city'] and len(a.replace(' ', '')) >= MIN_BASE_LETTERS


def same_manager_by_people(pa, pb):
    """Rule 2: the same people under a shared name word, in the same place."""
    if not (pa['words'] & pb['words']) or not pa['state'] or pa['state'] != pb['state']:
        return False
    shared = len(pa['people'] & pb['people'])
    smaller = min(len(pa['people']), len(pb['people']))
    return shared >= MIN_SHARED_PEOPLE and shared * 2 >= smaller


def candidate_pairs(prof):
    keys = sorted(k for k in prof if k.strip())
    by_first = collections.defaultdict(list)
    for k in keys:
        by_first[k.split()[0]].append(k)
    for group in by_first.values():
        for a in group:
            for b in group:
                if is_prefix(a, b):
                    yield 'base', a, b
    by_person = collections.defaultdict(set)
    for k, p in prof.items():
        for person in p['people']:
            by_person[person].add(k)
    seen = set()
    for ks in by_person.values():
        if len(ks) > MAX_FIRMS_PER_PERSON:
            continue
        for a in ks:
            for b in ks:
                if a < b and (a, b) not in seen and not is_prefix(a, b) and not is_prefix(b, a):
                    seen.add((a, b))
                    yield 'people', a, b


def merged_programs(prof, keys):
    out = {}
    for k in keys:
        for prog, when in prof[k]['programs'].items():
            out[prog] = min(out.get(prog, when), when)
    return out


def families(by_key, brand_words):
    """Returns {key: family key} for every key, and the list of joins made (rule, a, b)."""
    prof = profiles(by_key, brand_words)
    joiner = Joiner(prof)
    members = {k: {k} for k in prof}
    joins = []
    for rule, a, b in candidate_pairs(prof):
        ra, rb = joiner.find(a), joiner.find(b)
        if ra == rb:
            continue
        pa, pb = prof[a], prof[b]
        ok = same_manager_by_base(a, b, pa, pb) if rule == 'base' else same_manager_by_people(pa, pb)
        if not ok:
            continue
        # The fund sequence must not collide anywhere in the two families being joined.
        if clashes(merged_programs(prof, members[ra]), merged_programs(prof, members[rb])):
            continue
        joiner.union(ra, rb)  # rb now points at ra
        members[ra] |= members.pop(rb)
        joins.append((rule, a, b))
    # The family keeps the key that is the base name of the most others ('sequoia'), then the one with most funds.
    family_of = {}
    for group in members.values():
        head = min(group, key=lambda k: (-sum(is_prefix(k, o) for o in group), -prof[k]['funds'], len(k), k))
        for k in group:
            family_of[k] = head
    return family_of, joins


def common_name(names, base_key):
    """The shared leading words of the members' names ('Sequoia Capital'), if they include the base name's first word."""
    split = [n.split() for n in names if n]
    first = base_key.split()[0]
    split = [s for s in split if s and s[0].lower().strip("'") == first]
    if len(split) < 2:
        return None
    prefix = []
    for words in zip(*split):
        if len({w.lower() for w in words}) != 1:
            break
        prefix.append(words[0])
    while prefix and prefix[-1].lower() in ('&', 'and', '-'):
        prefix.pop()
    return ' '.join(prefix) or None
