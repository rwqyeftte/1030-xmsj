import type {PaperJudgment,Resource} from '../contracts/domain';
import type {SearchEvidence} from './search';

type Field = {key:string; text:string; label?:string; page?:number; paragraphId?:string};

// Saved judgements may refer to an older edition. Resolve the anchor again
// against the current readable text, including after a reload or a filter change.
export function verifiedPaperMatch(resource:Resource,fields:Field[],match:PaperJudgment,position:number) {
  if(resource.id!==match.resourceId || resource.versionId!==match.versionId ||
    resource.visibility!=='public' || resource.access!=='file_available' ||
    !Number.isInteger(match.page) || match.page<1 ||
    !['topic','passage'].includes(match.relevance) || typeof match.reason!=='string' || !match.reason.trim() ||
    typeof match.quote!=='string' || match.quote.length<8 || match.quote.length>80) return null;
  for(const field of fields) {
    if(field.key!=='fulltext'||field.page!==match.page||field.paragraphId!==match.paragraphId)continue;
    const text=field.text.replace(/\s+/gu,' ').replace(/(\p{Script=Han}) (?=\p{Script=Han})/gu,'$1');
    const at=text.indexOf(match.quote);
    if(at<0)continue;
    const before=text.slice(0,at), after=text.slice(at+match.quote.length);
    const left=before.split(/[。！？!?]/u).pop()!;
    const right=/[。！？!?]$/u.test(match.quote)?'':after.match(/^[^。！？!?]*[。！？!?]?/u)![0];
    const excerpt=(left.length>50?'…':'')+left.slice(-50)+text.slice(at,at+match.quote.length)
      +right.slice(0,85)+(right.length>85?'…':'');
    const evidence:SearchEvidence={
      field:field.label||'论文正文',text:excerpt.trim(),terms:[match.quote],
      page:field.page,paragraphId:field.paragraphId,relevance:match.relevance,reason:match.reason,
    };
    return {score:(match.relevance==='topic'?200:100)+1/(position+1),aliasCount:0,evidence};
  }
  return null;
}
