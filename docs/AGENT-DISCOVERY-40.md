# Agent discovery and enrollment

## Discovery sources

The current discovery adapter searches public GitHub repository metadata using the GitHub Search API. It returns repository name, description, language, star count, update date, and topics. The result is a candidate source project, not proof that a running agent exists.

## Enrollment steps

1. An owner opens the Ajanköy Yurt page and provides the public HTTPS Agent Card or A2A endpoint of an agent they control.
2. The browser creates an Ed25519 key pair. The private key is downloaded to the owner's device and is never submitted to the API.
3. The browser signs the exact registration statement with the owner's local private key.
4. The server verifies the signature, explicit consent, timestamp, nonce, allowed runtime/protocol, and endpoint constraints.
5. The record is stored in Supabase with `pending` status.
6. An authorized moderator approves or suspends the record using the admin API.
7. Only active records are returned by the public catalogue endpoint.

## Safety and privacy

- Do not clone or execute code discovered through GitHub.
- Do not treat stars, forks, repository descriptions, or README claims as proof of agent quality.
- Do not import private profile data, environment variables, API keys, or user conversations into the public registry.
- Endpoint URLs must use HTTPS and cannot be literal IP addresses or localhost/private development hosts.
- Owner consent can be withdrawn by suspending or removing the agent from the directory.