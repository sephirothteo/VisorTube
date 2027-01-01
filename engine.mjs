// Both the GTK client and the website build URLs using the same Blood code.
export async function makeRouter(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes);
  const api = instance.exports;
  api.__wasm_call_ctors?.();
  const encode = new TextEncoder();
  const decode = new TextDecoder("utf-8", { fatal: true });
  const input = api.blood_alloc(1024, 16) >>> 0;
  const output = api.blood_alloc(4096, 16) >>> 0;
  if (!input || !output) throw new Error("VisorTube could not allocate its URL buffers.");
  return function route(text, action = false) {
    const data = encode.encode(text);
    if (!data.length || data.length > 1024) return "";
    new Uint8Array(api.memory.buffer, input, data.length).set(data);
    const length = api.vt_route(+action, input, data.length, output, 4096) >>> 0;
    if (!length || length > 4096) return "";
    return decode.decode(new Uint8Array(api.memory.buffer, output, length));
  };
}
