// Only writes of the same key need ordering. A rejected write must not stop later ones.
export function createOrderedWriter(write:(key:number,value:number)=>Promise<void>){
  const tails=new Map<number,Promise<void>>();
  return {
    set(key:number,value:number){
      const next=(tails.get(key) ?? Promise.resolve()).catch(()=>{}).then(()=>write(key,value));
      tails.set(key,next);
      const clear=()=>{if(tails.get(key)===next)tails.delete(key);};
      void next.then(clear,clear);
      return next;
    },
    async drain(key:number){
      for(let t=tails.get(key);t;t=tails.get(key)) {
        await t.catch(()=>{});
        if(t===tails.get(key))break;
      }
    },
  };
}
