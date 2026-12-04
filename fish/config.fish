source /usr/share/cachyos-fish-config/cachyos-config.fish

function ripdvd --description "Rip a DVD to Jellyfin"
    command rip-dvd-movie $argv
end

# Skip the greeting in tmux and Herdr's integrated terminal.
function fish_greeting
    if not set -q TMUX; and not set -q HC_TERMINAL_ID
        fastfetch
    end
end

# opencode
fish_add_path /home/chase/.opencode/bin

abbr -a mp mpremote
abbr -a greet fastfetch

# Use the personal update script instead of the CachyOS update alias.
fish_add_path /home/chase/.local/bin
function update --description "Update repository and AUR packages, then clean caches"
    command /home/chase/.local/bin/update $argv
end


# Default editor
set -gx EDITOR "code --wait"
set -gx VISUAL "code --wait"

# Added by Antigravity CLI installer
set -gx PATH "/home/chase/.local/bin" $PATH

# fzf: Alt+C = cd into a subfolder, Ctrl+T = insert a path, Ctrl+R = history search
if status is-interactive; and type -q fzf
    set -gx FZF_DEFAULT_COMMAND 'fd --type f --hidden --exclude .git'
    set -gx FZF_CTRL_T_COMMAND 'fd --hidden --exclude .git --exclude node_modules --exclude target --exclude .venv'
    set -gx FZF_ALT_C_COMMAND 'fd --type d --hidden --exclude .git --exclude node_modules --exclude target --exclude .venv'
    fzf --fish | source
end

# cdf [query]: fuzzy-jump to any folder under ~ (one exact match jumps straight there)
function cdf --description "Fuzzy cd to a folder anywhere under ~"
    set -l dir (fd --type d --hidden --base-directory ~ \
        --exclude .git --exclude node_modules --exclude target --exclude .venv --exclude .pio \
        --exclude .cache --exclude .local/share/Steam --exclude .steam --exclude .cargo --exclude .rustup \
        --exclude .npm --exclude .platformio --exclude .wine --exclude __pycache__ \
        | fzf --query "$argv" --select-1 --exit-0 --height 40% --reverse \
              --preview 'ls -A --color=always ~/{}' --preview-window right,40%)
    and cd ~/$dir
end
