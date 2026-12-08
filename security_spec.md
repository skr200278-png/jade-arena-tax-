# Security Specification — Task & Game Hub (JadeArena)

## Data Invariants
1. **Atomic Balance & Ledger Integrity**: A player cannot modify `users/{uid}.balance` arbitrarily; every balance update by a user requires an atomic `point_ledger` entry created in the same batch (`existsAfter` + `getAfter`), and `users/{uid}.balance` must equal `existing.balance + ledger.amount` (non-negative).
2. **Deterministic Anti-Duplicate Task Claims**: Every claim document ID in `task_claims` must equal `{taskId}_{userId}` and link to an active `tasks/{taskId}` document, preventing duplicate claims per user per task.
3. **Anti-Self-Referral & Anti-Duplicate Referral**: Every `referrals/{uid}` document uses `referredUid == request.auth.uid` as document ID and strictly requires `referrerUid != request.auth.uid`.
4. **Verified Payouts**: Only admins can transition `withdrawal_requests` out of `pending`, and marking `status == 'paid'` requires a non-empty `paymentReference` (`size() >= 3`).
5. **Admin Isolation**: Admin actions require either the verified bootstrapped admin email (`sr0632890@gmail.com` with `email_verified == true`) or membership in `/admins/{uid}` with `email_verified == true`.
6. **PII Isolation**: User emails live exclusively in `/users/{uid}/private/info`, readable only by the owner or an admin.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Attacker sets email to `sr0632890@gmail.com` with `email_verified: false` and tries to create a game in `/games`.
2. **Self-Assigned Admin Escalation**: Non-admin player writes `/admins/{uid}` with `role: 'super_admin'`.
3. **Arbitrary Balance Inflation**: Player updates `/users/{uid}` directly `{ balance: 999999 }` without a matching atomic `point_ledger` write.
4. **Shadow Field Injection on Profile**: Player updates `/users/{uid}` adding `{ suspiciousFlag: false, status: 'active' }` alongside handle edit.
5. **Duplicate Task Claim Bypass**: Player creates `/task_claims/arbitrary_id` instead of `{taskId}_{uid}` to claim the same task twice.
6. **Inflated Task Reward Claim**: Player writes `/task_claims/{taskId}_{uid}` with `rewardPoints: 99999` instead of `tasks/{taskId}.rewardPoints`.
7. **Self-Referral Fraud**: Player creates `/referrals/{uid}` with `referrerUid == request.auth.uid`.
8. **Fake Game Score Without Session**: Player writes `/game_scores/fake` referencing a nonexistent `sessionId`.
9. **Reward Exceeding Game Cap**: Player writes `/game_scores/overcap` with `pointsAwarded > game.maxRewardLimit`.
10. **Payout Mark-Paid Without Reference**: Admin or user tries to update `/withdrawal_requests/{id}` to `status: 'paid'` with empty `paymentReference`.
11. **Cross-User PII Read**: Authenticated user A reads `/users/userB/private/info`.
12. **Blanket User List Scraping**: Non-admin user lists `/users` or `/withdrawal_requests` without scoping to their own `uid`.
