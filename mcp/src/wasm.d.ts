// The one WebAssembly type this package names. Node has WebAssembly at run time; the "dom" lib that declares it is not
// loaded here, so the compiled module is an opaque handle passed from the parent to the sandbox worker.
declare namespace WebAssembly {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Module {}
}
