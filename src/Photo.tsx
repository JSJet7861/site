export function Photo({src,alt,priority=false}:{src:string;alt:string;priority?:boolean}){
 return <div className="photo-frame"><img src={src} alt={alt} loading={priority?'eager':'lazy'} decoding="async"/></div>;
}
