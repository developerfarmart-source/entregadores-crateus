import {generate} from './engine.mjs?v=fim-semana-feriado-v1';
self.onmessage=({data})=>{
  try {self.postMessage({result:generate(data.config,data.history)});}
  catch(error){self.postMessage({error:error.message});}
};
