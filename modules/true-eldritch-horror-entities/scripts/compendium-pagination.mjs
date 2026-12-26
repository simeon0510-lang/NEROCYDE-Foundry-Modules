export const PAGE_SIZE=6;
const normalize=v=>String(v??"").normalize("NFKC").toLocaleLowerCase().trim();
export function filterCompendium(monsters,query="",localize=k=>k){
 const terms=normalize(query).split(/\s+/).filter(Boolean);
 if(!terms.length)return [...monsters];
 return monsters.filter(m=>{const haystack=normalize([m.name,m.id,localize(m.cardTag),localize(m.cardBlurb),localize(m.description)].join(" "));return terms.every(word=>haystack.includes(word));});
}
export function paginateCompendium(monsters,page=0){
 const pageCount=Math.max(1,Math.ceil(monsters.length/PAGE_SIZE));
 const index=Math.max(0,Math.min(pageCount-1,Number.isFinite(page)?Math.floor(page):0));
 return {monsters:monsters.slice(index*PAGE_SIZE,index*PAGE_SIZE+PAGE_SIZE),indexPage:index,pageNumber:index+1,pageCount,hasPrevious:index>0,hasNext:index<pageCount-1,matchCount:monsters.length};
}