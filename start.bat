@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动《三国 HD-2D》开发服务器 http://localhost:8677/hd2d-mvp/
start "" http://localhost:8677/hd2d-mvp/
python hd2d-mvp\tools\serve.py 8677
