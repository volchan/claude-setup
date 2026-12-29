# Agents' tokens on macOS

The tokens are in the keychain.

**Say with the question**: sessions started over SSH cannot read the keychain (`launchctl managername` prints `Background`, not
`Aqua`), so `gh` and `git` fail there.

## Storing them (part 2)

The first line of each pair stores, and asks for the value twice. The second shows only `1` for a well-formed token. `0`: the paste took
something else along, such as the prompt character. Store it again.

```sh
security add-generic-password -U -s "<id>" -a "<owner>" -w
security find-generic-password -s "<id>" -a "<owner>" -w | grep -cE '^github_pat_[A-Za-z0-9_]{82}$'
security add-generic-password -U -s "<board id>" -a "<owner>" -w
security find-generic-password -s "<board id>" -a "<owner>" -w | grep -cE '^ghp_[A-Za-z0-9]{36}$'
```

## Later

`the keychain is locked for this session`: the terminal program or Claude was started over SSH, after a reboot for instance. Start it
again from the desktop. Another way, **not tried**, say so: the person types `security unlock-keychain` in their own terminal. Never
ask for the password in the chat.

Undo, step 3: `security delete-generic-password -s "<id>" -a "<owner>"`, and the same with `"<board id>"`.
