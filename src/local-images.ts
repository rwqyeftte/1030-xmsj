import craftRecords from '../contracts/craft-image-catalog.json';
import records from '../contracts/local-image-catalog.json';
import type {AppData,DemoContent,Resource} from '../contracts/domain';
import type {FeaturedItem} from './featured';
import {catalogAvailable,imageFiles,craftImageFiles} from './catalog-hosting';

type LocalImage = typeof records[number] & {collection?:string; order?:number};
const images:LocalImage[]=[...records,...craftRecords];
const catalog=new Map(images.map(image=>[image.id,image]));
const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};

export function localImage(id:string){return catalog.get(id);}
export function localImagePath(image:LocalImage,thumbnail=false){
  return (image.collection?craftImageFiles:imageFiles)+image.id+(thumbnail?'-thumb.jpg':'.'+extensions[image.mime]);
}

function resourceFor(image:LocalImage):Resource {
  const names=[image.filename,...image.aliases].join('、');
  const label=(image.collection||'图片文件夹')+' / '+names;
  return {
    id:image.id,versionId:image.version,title:image.title,mediaType:'image',catalogOrigin:'local_catalog',
    visibility:'public',ownerId:null,isDemo:false,access:'file_available',
    authors:image.authors.length?image.authors:null,sourceDate:image.date,sourceDateType:image.date?(image.collection?'publication':'object'):null,
    dateNote:image.collection?'封底署记的画集编制年。':image.date?'按原图下方题注著录。':'',description:image.description,subjects:image.subjects,
    provenance:{kind:'user_input',sourceLabel:label,sourceUrl:localImagePath(image),
      note:image.caption?'原图印刷题注「'+image.caption+'」。':'按原始图片画面编目。'},
    availabilityNote:'可查看 '+image.width+' × '+image.height+' 像素原图，框选局部并记录观察。',
    rightsStatus:'unverified',contentId:'local-image-'+image.id,createdAt:image.collection?'2026-12-10T00:00:00.000Z':'2026-12-06T00:00:00.000Z',
  };
}

// Reuse the media viewer and links without adding local files to the editorial collection.
export function localImageMedia(resource?:Resource):FeaturedItem|undefined {
  if(resource?.catalogOrigin!=='local_catalog'||resource.visibility!=='public'||resource.mediaType!=='image'||resource.access!=='file_available')return;
  const image=localImage(resource.id);
  if(!image||image.version!==resource.versionId)return;
  return {
    code:image.id,mediaType:'image',image:localImagePath(image,true),file:localImagePath(image),fileAddedAt:undefined,
    source:{title:image.title,description:image.description,imageAlt:image.description||image.title,authors:image.authors,
      date:image.date,dateNote:resource.dateNote,subjects:image.subjects,sourceLabel:resource.provenance.sourceLabel,
      license:'授权情况未核实',filename:image.filename,width:image.width,height:image.height},
  };
}

export function withLocalImages(data:AppData):AppData {
  const managedId=/^LI-[a-f0-9]{12}$/;
  const resources=data.resources.filter(r=>!(r.catalogOrigin==='local_catalog'&&r.mediaType==='image'&&
    r.visibility==='public'&&managedId.test(r.id)));
  const reserved=new Set(resources.map(r=>r.id));
  const contents=data.contents.filter(c=>reserved.has(c.resourceId)||!managedId.test(c.resourceId)||c.id!=='local-image-'+c.resourceId);
  if(!catalogAvailable())return resources.length===data.resources.length&&contents.length===data.contents.length?data:{...data,resources,contents};
  for(const image of images) {
    if(reserved.has(image.id))continue;
    const resource=resourceFor(image);
    resources.push(resource);
    const content:DemoContent={id:resource.contentId!,resourceId:resource.id,versionId:image.version,
      kind:'image',width:image.width,height:image.height,label:image.title,warning:resource.provenance.sourceLabel,shapes:[]};
    contents.push(content);
  }
  return {...data,resources,contents};
}
