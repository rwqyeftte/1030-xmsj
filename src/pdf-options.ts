export function pdfOptions(file:string) {
  const options={url:file,isEvalSupported:false};
  if(!file.startsWith('/api/local-papers/')) return options;
  const assets=new URL('/api/local-pdf-engine/',location.href).href;
  return {...options,disableStream:true,disableAutoFetch:true,cMapUrl:assets+'cmaps/',
    cMapPacked:true,standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/'};
}
