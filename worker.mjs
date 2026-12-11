import {generate} from './engine.mjs?v=folga-pendente';
self.onmessage=({data})=>{
  try {self.postMessage({result:generate(data.config,data.history)});}
  catch(error){self.postMessage({error:error.message});}
};
