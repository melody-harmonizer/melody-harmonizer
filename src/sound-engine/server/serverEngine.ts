/**
 * PART 2 OF 2: PYTHON SERVER, the side of the browser.
 *
 * WHAT HAPPENS: the browser opens a WebSocket (a connection that stays open in
 * both directions), sends the notes, and waits for the samples.
 * The other side of the connection is server.py, which must be running.
 */
import type { Score } from "../engine";

// The address of the server. "localhost" means this same computer.
// TO CHANGE THE PORT: change 8765 here and PORT in server.py.
const SERVER_URL = "ws://localhost:8765";

export function renderWithServer(score: Score): Promise<Float32Array<ArrayBuffer>> {
  // A Promise is an answer that comes later: resolve = it worked, reject = it failed.
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(SERVER_URL);
    socket.binaryType = "arraybuffer"; // we want the samples as raw numbers

    // 1. Connected: send the notes as a text (JSON).
    socket.onopen = () => socket.send(JSON.stringify(score));

    // 2. The answer: samples if it worked, a text if there was an error.
    socket.onmessage = (event) => {
      if (typeof event.data === "string") reject(new Error(event.data));
      else resolve(new Float32Array(event.data));
      socket.close();
    };

    // 3. No server: main.ts shows this message and plays the simple sound.
    socket.onerror = () => reject(new Error("Python server not found. Start server.py first"));

    // 4. The server stopped before the answer. After an answer, this line does nothing.
    socket.onclose = () => reject(new Error("Python server stopped"));
  });
}
