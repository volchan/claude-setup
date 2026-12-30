# Volchan code: asks about a newer version when a terminal opens. The installer made this file, and removes it.
# The startup file of zsh or bash reads it, so nothing here may fail, print or wait. Most of the time it reads one line of the file "due": the
# time of the next lookup, and of the next question or 0. Only then node starts, at the first prompt. No answer comes from the network here.
__volchan_code() {
  local look="" ask="" now=""
  # Not for a shell that a program starts: one command, an editor, an agent, a script.
  case "$-" in *i*) ;; *) return 0 ;; esac
  [ -z "${ZSH_EXECUTION_STRING-}${BASH_EXECUTION_STRING-}" ] && [ "${TERM-dumb}" != dumb ] || return 0
  [ -z "${CLAUDECODE-}${AI_AGENT-}${AGENT-}${CODEX_CI-}${CURSOR_AGENT-}${GEMINI_CLI-}${OPENCODE-}${CLINE_ACTIVE-}${CI-}" ] || return 0
  [ -z "${VOLCHAN_CODE_NO_VERSION_CHECK-}${CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC-}" ] || return 0
  # herdr is about to start again the agent of this terminal.
  [ -z "${__revive-}" ] || return 0
  { IFS=' ' read -r look ask < "$HOME/.local/share/volchan-code/due"; } 2>/dev/null || return 0
  [ -z "${ZSH_VERSION-}" ] || zmodload zsh/datetime 2>/dev/null || return 0
  # bash 5, bash 4, then the one of macOS, where date takes 4 ms.
  now=${EPOCHSECONDS-}; [ -n "$now" ] || printf -v now '%(%s)T' -1 2>/dev/null || now=$(date +%s) || return 0
  [ -n "$look" ] && [ -n "$ask" ] || return 0
  case "$look$ask$now" in *[!0-9]*) return 0 ;; esac
  if [ "$ask" != 0 ] && [ "$now" -ge "$ask" ]; then look=__volchan_code_ask
  # More than a day ahead, the clock was wrong.
  elif [ "$now" -ge "$look" ] || [ "$((look - now))" -gt 90000 ]; then look=__volchan_code_look
  else return 0; fi
  # Just before the first prompt: earlier, Ctrl-C would end the startup file.
  if [ -n "${ZSH_VERSION-}" ]; then zmodload zsh/sched 2>/dev/null && sched +0 "$look" || return 0
  elif [ -n "${BASH_VERSION-}" ]; then PROMPT_COMMAND="$look;${PROMPT_COMMAND-}"; fi
}
__volchan_code_ask() { __volchan_code_start ask; }
__volchan_code_look() { __volchan_code_start look; }
__volchan_code_start() {
  local dir="" script=""
  if [ "$1" = ask ] && ! { [ -t 0 ] && [ -t 1 ]; }; then
    __volchan_code_wait; return 0
  fi
  [ -z "${BASH_VERSION-}" ] || PROMPT_COMMAND=${PROMPT_COMMAND#"__volchan_code_$1;"}
  # Another program can have kept their names, so they stay.
  __volchan_code_ask() { :; }; __volchan_code_look() { :; }
  [ -z "${__revive-}" ] || return 0
  { while IFS= read -r dir; do
    [ ! -f "$dir/hooks/volchan-terminal.mjs" ] || { script="$dir/hooks/volchan-terminal.mjs"; break; }
  done < "$HOME/.local/share/volchan-code/due"; } 2>/dev/null || :
  [ -n "$script" ] || return 0
  if [ "$1" = look ]; then ( __volchan_code_node "$script" look & ) </dev/null >/dev/null 2>&1 || :
  elif ! __volchan_code_typed; then ( __volchan_code_node "$script" ask ) || :; fi
}
# The instant prompt of powerlevel10k holds the terminal until zsh has drawn the first prompt. So the question comes right after it, unless
# something is typed, and the prompt is drawn again. In eval, since sh and bash cannot read it.
__volchan_code_wait() {
  [ -n "${__p9k_instant_prompt_active-}" ] || return 0
  eval '
    typeset -g __volchan_code_fd
    __volchan_code_now() {
      zle -F $__volchan_code_fd; exec {__volchan_code_fd}<&-; unset __volchan_code_fd
      [[ -z $BUFFER && $PENDING == 0 ]] || return 0
      local mode="$(stty -g <$TTY)" paste="${zle_bracketed_paste-}"
      zle -I; [[ -z $paste ]] || print -rn -- "${zle_bracketed_paste[2]}"
      stty sane <$TTY; __volchan_code_ask <$TTY; stty "$mode" <$TTY
      [[ -z $paste ]] || print -rn -- "${zle_bracketed_paste[1]}"
      zle reset-prompt
    }
    exec {__volchan_code_fd}</dev/null && zle -N __volchan_code_now && zle -F -w $__volchan_code_fd __volchan_code_now'
}
# In a shell of its own, which it replaces. A function or an alias with that name could load more.
__volchan_code_node() {
  PATH="${PATH:+$PATH:}$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"; export PATH
  { unset -f node; unalias node; command -v node; } >/dev/null 2>&1 || exit 0
  exec node "$@"
}
# Whether something is typed already: that is for the prompt, not an answer. bash 3.2 cannot say.
__volchan_code_typed() {
  local mode="" typed=1
  mode=$(stty -g 2>/dev/null) && stty -icanon 2>/dev/null || return 1
  if [ -n "${ZSH_VERSION-}" ]; then zmodload zsh/zselect 2>/dev/null && zselect -t 0 -r 0 >/dev/null 2>&1 && typed=0
  elif [ "${BASH_VERSINFO-0}" -gt 3 ]; then read -r -t 0 && typed=0; fi
  stty "$mode" 2>/dev/null
  return "$typed"
}
__volchan_code
unset -f __volchan_code
