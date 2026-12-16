@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   三国 HD-2D  -  安卓手机游玩
echo ============================================
echo.
echo 1) 确保手机和这台电脑连的是同一个 Wi-Fi
echo 2) 服务器启动后，用手机浏览器打开下面给出的地址
echo    （或扫描生成的「扫码进入游戏.png」）
echo.

netstat -ano | findstr /r /c:":8677 .*LISTENING" >nul 2>&1
if errorlevel 1 (
  echo 正在启动服务器...
  start "三国HD-2D server" /min python hd2d-mvp\tools\serve.py 8677
  timeout /t 3 /nobreak >nul
) else (
  echo 服务器已在运行。
)

python hd2d-mvp\tools\lan_qr.py 8677
echo.
echo 提示：进游戏后横屏，浏览器菜单里选「添加到主屏幕」可得全屏体验。
echo 关闭本窗口不会停止服务器；要停止请到任务管理器结束 python 进程。
pause
