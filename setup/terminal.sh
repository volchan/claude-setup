# Volchan code: asks about a newer version when a terminal opens. The installer made this file, and removes it.
# The startup file of zsh or bash reads it, so nothing here may fail, print or wait. Most of the time it reads the file "due": the time of the
# next lookup, and of the next question or 0. Only then node starts, at the first prompt. No answer comes from the network here.
# Another shell can read ~/.profile: it stops here.
[ -n "${ZSH_VERSION-}${BASH_VERSION-}" ] || return 0
# Made here: zsh can be set to warn about one that a function makes.
__volchan_code_mode=""
__volchan_code() {
  local look="" ask="" now="" due="$HOME/.local/share/volchan-code/due"
  # Not for a shell that a program starts: one command, an editor, an agent, a script.
  case "$-" in *i*) ;; *) return 0 ;; esac
  [ -z "${ZSH_EXECUTION_STRING-}${BASH_EXECUTION_STRING-}" ] && [ "${TERM-dumb}" != dumb ] || return 0
  [ -z "${CLAUDECODE-}${AI_AGENT-}${AGENT-}${CODEX_CI-}${CURSOR_AGENT-}${GEMINI_CLI-}${OPENCODE-}${CLINE_ACTIVE-}${CI-}" ] || return 0
  # Nor when herdr is about to start again the agent of this terminal.
  [ -z "${VOLCHAN_CODE_NO_VERSION_CHECK-}${CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC-}${__revive-}" ] || return 0
  [ -O "$due" ] && { IFS=' ' builtin read -r look ask < "$due"; } 2>/dev/null || return 0
  [ -z "${ZSH_VERSION-}" ] || zmodload zsh/datetime 2>/dev/null || return 0
  # bash 5, bash 4, then the one of macOS, where date takes 4 ms.
  now=${EPOCHSECONDS-}; [ -n "$now" ] || printf -v now '%(%s)T' -1 2>/dev/null || now=$(__volchan_code_run date +%s) || return 0
  [ -n "$look" ] && [ -n "$ask" ] || return 0
  case "$look$ask$now" in *[!0-9]*) return 0 ;; esac
  if [ "$ask" != 0 ] && [ "$now" -ge "$ask" ]; then __volchan_code_mode=ask
  elif [ "$now" -ge "$look" ]; then __volchan_code_mode=look
  else return 0; fi
  # Just before the first prompt: earlier, Ctrl-C would end the startup file.
  if [ -n "${ZSH_VERSION-}" ]; then zmodload zsh/sched 2>/dev/null && sched +0 __volchan_code_now || return 0
  # Not when it is read-only: to set it would end the startup file. A shell started from here can get the variable, but not the function.
  elif (unset PROMPT_COMMAND) 2>/dev/null; then
    __volchan_code_hook="declare -F __volchan_code_now >/dev/null && __volchan_code_now;"; PROMPT_COMMAND="$__volchan_code_hook${PROMPT_COMMAND-}"
  fi
}
__volchan_code_now() {
  local text="" said="" question="" answer="" code="" nl=$'\n'
  if [ "$__volchan_code_mode" = ask ] && ! { [ -t 0 ] && [ -t 1 ]; }; then
    __volchan_code_wait; return 0
  fi
  unset -f __volchan_code_now
  [ -z "${BASH_VERSION-}" ] || PROMPT_COMMAND=${PROMPT_COMMAND/"$__volchan_code_hook"/}
  if [ "$__volchan_code_mode" = look ]; then ( __volchan_code_node look & ) </dev/null >/dev/null 2>&1 || :; return 0; fi
  # bash 3.2 cannot see what is typed already: no question, only the command.
  if [ "${BASH_VERSINFO-9}" -lt 4 ]; then ( __volchan_code_node tell ) 2>/dev/null || :; return 0; fi
  # A DEBUG trap of theirs can print into what is read here, and the terminal would wait at an empty line.
  [ -z "$(:)" ] && text=$(__volchan_code_node ask 2>/dev/null) && [ -n "$text" ] || return 0
  __volchan_code_below
  said=${text%%"$nl"*} text=${text#*"$nl"} question=${text%%"$nl"*} text=${text#*"$nl"}
  if __volchan_code_typed; then printf '%s\n' "$said"; return 0; fi
  printf '%s %s ' "$said" "$question"
  answer=$(trap '__volchan_code_run false' INT; IFS=' ' builtin read -r answer; code=$?; printf %s "$answer"; [ "$code" = 0 ]) || printf '\n'
  case "$answer" in
    [yY]|[yY][eE][sS]|[oO]|[oO][uU][iI]) __volchan_code_below; ( trap - INT; __volchan_code_node update ) || : ;;
    ''|[nN]|[nN][oO]|[nN][oO][nN]) ;;
    # What was meant for the prompt goes there, and does not run.
    *) if [ -n "${WIDGET-}" ]; then BUFFER=$answer CURSOR=${#answer}; elif [ -n "${ZSH_VERSION-}" ]; then print -rz -- "$answer"
      else printf '%s %s\n' "$text" "${answer//[[:cntrl:]]/}"; fi ;;
  esac
  __volchan_code_below
}
# Under the prompt, with the terminal as a command gets it. After the widget below, zsh draws the prompt again, and keeps the settings it finds
# then for the commands: change none. It does both as soon as the window changes size, so each step goes there again.
__volchan_code_below() { [ -z "${ZSH_VERSION-}" ] || zle -I 2>/dev/null || :; }
# The instant prompt of powerlevel10k holds the terminal until zsh has drawn the first prompt. So the question comes right after it, unless
# something is typed.
__volchan_code_wait() {
  # With ignore_braces, the exec below would end the shell.
  [ -n "${__p9k_instant_prompt_active-}" ] && [[ ! -o ignore_braces ]] || return 0
  __volchan_code_widget() {
    zle -F $__volchan_code_fd; exec {__volchan_code_fd}<&-; unset __volchan_code_fd
    [[ -z $BUFFER && $PENDING == 0 && -z "$(:)" ]] || return 0
    local paste="${zle_bracketed_paste-}"
    # Ctrl-C is for what runs here, not for zsh, which would then wait for ever.
    setopt localoptions localtraps no_ksh_arrays; trap "" INT
    [[ -z $paste ]] || print -rn -- "${zle_bracketed_paste[2]}"
    __volchan_code_now <$TTY
    [[ -z $paste ]] || print -rn -- "${zle_bracketed_paste[1]}"
  }
  typeset -g __volchan_code_fd
  exec {__volchan_code_fd}</dev/null && zle -N __volchan_code_widget && zle -F -w $__volchan_code_fd __volchan_code_widget
}
# Each program runs in a shell of its own, which it replaces, and in /: PATH can hold a folder that depends on the current one. The folder of
# the person stays, and no hook of theirs runs. So no `exit` in a subshell: zsh runs zshexit there, and its text would be read.
__volchan_code_root() { if [ -n "${ZSH_VERSION-}" ]; then builtin cd -q /; else builtin cd /; fi; }
__volchan_code_run() { __volchan_code_root && exec "$@"; }
__volchan_code_node() {
  local node="" more="${PATH-}:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
  __volchan_code_root && node=$(PATH=$more; if [ -n "${ZSH_VERSION-}" ]; then whence -p node; else type -P node; fi) || return 0
  case "$node" in /*) exec "$node" "$HOME/.local/share/volchan-code/volchan-terminal.mjs" "$@" ;; esac
}
# Whether something is typed already: that is for the prompt, not an answer. Without -icanon, a line that has no Enter yet does not count.
__volchan_code_typed() {
  local mode="" typed=1
  [ -n "${BASH_VERSION-}" ] || zmodload zsh/zselect 2>/dev/null || return 1
  mode=$(__volchan_code_run stty -g 2>/dev/null) && ( __volchan_code_run stty -icanon ) 2>/dev/null || return 1
  if [ -n "${BASH_VERSION-}" ]; then builtin read -r -t 0 && typed=0
  else zselect -t 0 -r 0 >/dev/null 2>&1 && typed=0; fi
  ( __volchan_code_run stty "$mode" ) 2>/dev/null
  return "$typed"
}
__volchan_code
unset -f __volchan_code
