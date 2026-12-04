#!/bin/bash
# Notification hook: Desktop toast when Claude is idle or needs input.
# Reads $CLAUDE_NOTIFICATION_TYPE and $CLAUDE_NOTIFICATION_MESSAGE from env.

TYPE="${CLAUDE_NOTIFICATION_TYPE:-}"
MSG="${CLAUDE_NOTIFICATION_MESSAGE:-Claude needs your attention}"

# Map notification types to readable titles
case "$TYPE" in
  "idle_prompt")     TITLE="Claude is waiting for input" ;;
  "permission_prompt") TITLE="Claude needs permission" ;;
  "auth_success")    TITLE="Claude: Auth successful" ; exit 0 ;;  # Silent
  *)                 TITLE="Claude Code" ;;
esac

# Windows desktop notification via PowerShell balloon tooltip
powershell.exe -NoProfile -NonInteractive -Command "
  Add-Type -AssemblyName System.Windows.Forms
  \$notify = New-Object System.Windows.Forms.NotifyIcon
  \$notify.Icon = [System.Drawing.SystemIcons]::Information
  \$notify.BalloonTipIcon = 'Info'
  \$notify.BalloonTipTitle = '$TITLE'
  \$notify.BalloonTipText = '$MSG'
  \$notify.Visible = \$true
  \$notify.ShowBalloonTip(4000)
  Start-Sleep -Milliseconds 4500
  \$notify.Dispose()
" 2>/dev/null &

exit 0
