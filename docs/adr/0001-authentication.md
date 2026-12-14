# 0001. Authentication

Status: accepted.

## Context

The playbook practice `nextjs-self-hosted-auth` describes a self-hosted authentication for a Next.js app: opaque database sessions (only the SHA-256 of the cookie token stored), `auth_*` tables separate from `users`, one principal resolver for browser and machines, a rate limit on attempts, and a bootstrap of the first account. This project follows it, except where its context differs: a team of several members, no email address anywhere, no message ever sent, and nothing readable without signing in.

## Decision

The practice applies with four deviations.

1. **TOTP is optional per member, required at login once enabled** (the practice makes it mandatory and not removable). Passkeys are optional.
2. **A `users` table with a profile, a unique display name and an active state**, holding no login or secret. The first account is an `admin`, created at installation with the setup secret (`SETUP_SECRET`, a deployment variable) instead of an open bootstrap route.
3. **Accounts are created only through a single-use, hashed invitation** issued by an `admin`, who chooses the profile. The validity of an invitation is an application setting.
4. **Nothing is readable without authentication**, on the interface, the API and MCP. The API and MCP always require a bearer token and act with the rights of the member who owns it.

The password hash is argon2id (`@node-rs/argon2`), where the practice uses scrypt: the ticket asks for a maintained argon2id library.

## Consequences

- A member who has not enabled TOTP is protected only by their password.
- The setup secret protects the installation until the first account exists; it is compared in constant time and every attempt goes through the rate limiter.

Details of the tables and services: [authentication.md](../authentication.md).
