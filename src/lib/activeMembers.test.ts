import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activityBucket,
  isTeamAccount,
  relativeDays,
  sortByActivity,
  summarize,
  teamFromMembers,
  type PlatformMember,
} from "./activeMembers.ts";

const now = Date.parse("2026-12-13T12:00:00Z");
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
const m = (over: Partial<PlatformMember>): PlatformMember => ({
  member_id: Math.random().toString(36),
  first_name: "A",
  last_name: "B",
  email: "a@x.com",
  role: "member",
  membership_level: "Standard",
  account_created_at: ago(30),
  onboarding_completed: false,
  activated: false,
  last_sign_in_at: null,
  last_active_at: null,
  application_id: null,
  application_status: null,
  invited_at: null,
  ...over,
});

test("owners include non-admin teammates and drop test aliases", () => {
  const team = teamFromMembers([
    { id: "1", first_name: "Ben", last_name: "P", email: "ben@joinpier.com" },
    {
      id: "2",
      first_name: "Spencer",
      last_name: "Test",
      email: "spencer+receipttest@joinpier.com",
    },
    {
      id: "3",
      first_name: "David",
      last_name: "B",
      email: "david@joinpier.com",
    },
  ]);
  assert.deepEqual(
    team.map((t) => t.name),
    ["Ben P", "David B"],
  );
});

test("team accounts are recognised", () => {
  assert.ok(isTeamAccount({ email: "ben@joinpier.com", role: "member" }));
  assert.ok(isTeamAccount({ email: "x@gmail.com", role: "admin" }));
  assert.ok(!isTeamAccount({ email: "lp@family.com", role: "member" }));
});

test("activity buckets", () => {
  assert.equal(activityBucket(m({}), now), "never");
  assert.equal(
    activityBucket(m({ activated: true, last_active_at: ago(2) }), now),
    "week",
  );
  assert.equal(
    activityBucket(m({ activated: true, last_active_at: ago(20) }), now),
    "month",
  );
  assert.equal(
    activityBucket(m({ activated: true, last_active_at: ago(60) }), now),
    "quarter",
  );
  assert.equal(
    activityBucket(m({ activated: true, last_active_at: ago(200) }), now),
    "older",
  );
});

test("summary and sort", () => {
  const list = [
    m({ first_name: "never-old", account_created_at: ago(90) }),
    m({ first_name: "recent", activated: true, last_active_at: ago(1) }),
    m({ first_name: "never-new", account_created_at: ago(3) }),
    m({ first_name: "quiet", activated: true, last_active_at: ago(100) }),
  ];
  assert.deepEqual(summarize(list, now), {
    accounts: 4,
    activated: 2,
    active30: 1,
    never: 2,
  });
  assert.deepEqual(
    sortByActivity(list).map((x) => x.first_name),
    ["recent", "quiet", "never-new", "never-old"],
  );
});

test("relative days", () => {
  assert.equal(relativeDays(ago(0), now), "today");
  assert.equal(relativeDays(ago(1), now), "yesterday");
  assert.equal(relativeDays(ago(12), now), "12 days ago");
  assert.equal(relativeDays(ago(95), now), "3 months ago");
  assert.equal(relativeDays(null, now), "");
});
