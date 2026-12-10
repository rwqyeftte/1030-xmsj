import {craftPaperFiles,paperFiles,pdfEngineFiles} from './catalog-hosting';

export function pdfOptions(file:string) {
  const options={url:file,isEvalSupported:false};
  if(!file.startsWith(paperFiles) && !file.startsWith(craftPaperFiles)) return options;
  const assets=new URL(pdfEngineFiles,location.href).href;
  return {...options,disableStream:true,disableAutoFetch:true,cMapUrl:assets+'cmaps/',
    cMapPacked:true,standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/'};
}
