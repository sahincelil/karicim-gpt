# PC node security checklist

- Bind to `127.0.0.1` only.
- The node initiates outbound HTTPS polling; do not open a public inbound port.
- Use two separate high-entropy secrets: cloud node token and local operator token.
- Do not persist operator tokens in the browser.
- Do not accept shell commands, PowerShell snippets, URLs, file paths, or arbitrary tool names from agents.
- Do not include precise home addresses or personal contact details in task tickets.
- Do not connect actuators or physical controls.
- Require a local human operator decision for every task.
- Keep the data folder private to the OS user account and back it up securely.
- Revoke node credentials immediately if the computer is lost or compromised.
- Do not deploy on Windows 10 build 16299; it is not a supported production host.