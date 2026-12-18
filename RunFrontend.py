"""Start the built local UI and open it only once the server is ready."""
import asyncio
import os
from pathlib import Path
import webbrowser
import uvicorn


async def main():
    os.chdir(Path(__file__).resolve().parent)
    if not Path("web/dist/index.html").is_file():
        raise SystemExit("Build the frontend in web first with npm run build.")
    server = uvicorn.Server(uvicorn.Config(
        "can_u_hear_me.api:app", host="127.0.0.1", port=8000, access_log=False
    ))
    task = asyncio.create_task(server.serve())
    while not server.started and not task.done():
        await asyncio.sleep(.1)
    if server.started:
        print("Keep this window open. Press Ctrl+C to stop.", flush=True)
        webbrowser.open("http://127.0.0.1:8000/")
    await task


if __name__ == "__main__":
    asyncio.run(main())
