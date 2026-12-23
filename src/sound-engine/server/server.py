"""PART 2 OF 2: PYTHON SERVER, the side of Python.

WHAT HAPPENS: this program waits for the browser. When the notes arrive, it
calls render() of synth.py and sends the samples back.

HOW TO START IT, from the main folder of the project:
    pip install -r src/sound-engine/server/requirements.txt
    python src/sound-engine/server/server.py
Then choose "Python server (WebSocket)" in the page. Ctrl+C stops the server.
"""
import asyncio
import json
import sys
from pathlib import Path

import websockets

# synth.py is in the folder above this one: tell Python to look there too.
sys.path.append(str(Path(__file__).parent.parent))
from synth import render

HOST = "localhost"  # only this computer can connect
PORT = 8765         # TO CHANGE IT: change also SERVER_URL in serverEngine.ts


async def handler(socket):
    """Runs once for every browser that connects."""
    async for message in socket:            # wait for the next message
        try:
            score = json.loads(message)     # text -> Python dictionary
            samples = render(**score)       # ** gives each value to the input with the same name
            await socket.send(samples.tobytes())
        except Exception as error:          # something is wrong: send the reason as a text
            await socket.send(f"Python error: {error}")


async def main():
    """Opens the server and keeps it open."""
    # compression=None: the samples are sent as they are, which is faster.
    async with websockets.serve(handler, HOST, PORT, compression=None):
        print(f"Sound engine ready on ws://{HOST}:{PORT}  (Ctrl+C to stop)")
        await asyncio.Future()              # wait forever


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:               # Ctrl+C: close without an error message
        pass
