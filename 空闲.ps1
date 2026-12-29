param([switch]$Once,[int]$Owner)
# 仅读取当前 Windows 会话距离上次输入的毫秒数，不采集按键、窗口名或屏幕内容。
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IdleClock {
    [StructLayout(LayoutKind.Sequential)]
    struct Input { public uint size; public uint tick; }
    [DllImport("user32.dll")]
    static extern bool GetLastInputInfo(ref Input data);
    [DllImport("kernel32.dll")] static extern uint GetTickCount();
    [DllImport("kernel32.dll")] static extern bool QueryUnbiasedInterruptTime(out ulong time);
    public static long AwakeMs() {
        ulong t;
        return QueryUnbiasedInterruptTime(out t) ? (long)(t/10000) : -1;
    }
    public static uint Age() {
        var input = new Input { size = 8 };
        if(!GetLastInputInfo(ref input)) throw new InvalidOperationException();
        return unchecked(GetTickCount() - input.tick);
    }
}
"@

$mySession = (Get-Process -Id $PID).SessionId
do {
    # 最小化仍算打开。只上报是否还有主窗口，不读取标题。
    $present = $false
    $unknown = $false
    foreach ($p in (Get-Process -Name ChatGPT,Codex -ErrorAction SilentlyContinue)) {
        try {
            if ($p.SessionId -eq $mySession -and $p.MainWindowHandle -ne 0) {
                $present = $true
                break
            }
        } catch { $unknown = $true }
    }
    if (!$present -and $unknown) { $present = $null }
    $sample = @{idle=[IdleClock]::Age(); window=$present; awake=[IdleClock]::AwakeMs(); at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}
    [Console]::WriteLine(($sample | ConvertTo-Json -Compress))
    if ($Once) { break }
    Start-Sleep -Seconds 2
} while ($Owner -and (Get-Process -Id $Owner -ErrorAction SilentlyContinue))
