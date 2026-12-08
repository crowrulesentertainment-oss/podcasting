/** Identity-free bounded retry coordinator; caller must re-verify Auth on retry. */
export function createAuthRecoveryBackoff({schedule=(fn,delay)=>setTimeout(fn,delay),cancel=handle=>clearTimeout(handle),delays=[250,1000,4000],onRetry}={}){
 if(typeof schedule!=="function"||typeof cancel!=="function"||typeof onRetry!=="function")throw new TypeError("schedule, cancel, and onRetry are required");
 if(!Array.isArray(delays)||delays.some(n=>!Number.isFinite(n)||n<0))throw new TypeError("retry delays must be non-negative numbers");
 const retryDelays=Object.freeze([...delays]);let generation=0,attempt=0,pending=null,stopped=false;
 function clear(){if(pending!==null){try{cancel(pending);}catch{}pending=null;}}
 function reset(){generation++;attempt=0;stopped=false;clear();return Object.freeze({state:"reset",attempt});}
 function fail(){if(stopped)return Object.freeze({state:"stopped",attempt});clear();if(attempt>=retryDelays.length)return Object.freeze({state:"exhausted",attempt});const ticket=generation,delay=retryDelays[attempt++];pending=schedule(()=>{pending=null;if(stopped||ticket!==generation)return;void onRetry(Object.freeze({attempt,delay}));},delay);return Object.freeze({state:"scheduled",attempt,delay});}
 function recover(){generation++;clear();attempt=0;stopped=false;return Object.freeze({state:"recovered",attempt});}
 function stop(){generation++;clear();stopped=true;return Object.freeze({state:"stopped",attempt});}
 return Object.freeze({fail,recover,reset,stop,getState(){return Object.freeze({attempt,pending:pending!==null,stopped,generation,maxAttempts:retryDelays.length});}});
}
