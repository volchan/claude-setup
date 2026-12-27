#!/bin/sh
# jq is not on every machine (Git Bash on Windows): fall back to node to read the prompt.
in=$(cat)
p=$(printf '%s' "$in" | jq -r '.tool_input.prompt // ""' 2>/dev/null) || p=$(printf '%s' "$in" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).tool_input?.prompt??"")}catch{}})')
printf '%s' "$p" | grep -q 'DESIGN\.md' && exit 0
# Many projects have a mods/ folder: it means herdr only when the session runs in herdr's own folder.
printf '%s' "$p" | grep -q 'herdr' || { printf '%s' "$p" | grep -q 'mods/' && printf '%s' "$in" | grep -Eq '"cwd" *: *"[^"]*herdr-app'; } || exit 0
printf '%s' "$p" | grep -Eiq '\b(ui|ux|design|modal|modale|dialog|render|icon|icons|layout|island|bouton|button|redesign|mockup|maquette)\b' || exit 0
echo "Herdr UI work: the agent prompt must tell it to read ~/.config/herdr-app/DESIGN.md first and follow it." >&2
exit 2
