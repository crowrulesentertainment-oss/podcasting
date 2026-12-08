const PROJECT_REF=/^[a-z0-9]{20}$/;
const FORBIDDEN_KEYS=["serviceRoleKey","service_role_key","service_role","secretKey","secret_key"];
function reject(message){throw Object.assign(new Error(message),{code:"QUEUE_STAGING_TARGET_REJECTED"});}

/**
 * Validates configuration before a disposable staging test can run.
 * This module never creates a Supabase client or performs network/database work.
 */
export function validateQueueStagingTarget(config={}){
 if(config.environment!=="staging")reject("explicit staging environment required");
 if(typeof config.projectRef!=="string"||!PROJECT_REF.test(config.projectRef))reject("invalid staging project reference");
 if(typeof config.productionProjectRef!=="string"||!PROJECT_REF.test(config.productionProjectRef))reject("production project reference required for comparison");
 if(config.projectRef===config.productionProjectRef)reject("production project is forbidden");
 if(typeof config.supabaseUrl!=="string")reject("staging Supabase URL required");
 let url;
 try{url=new URL(config.supabaseUrl);}catch{reject("invalid staging Supabase URL");}
 if(url.protocol!=="https:"||url.hostname!==`${config.projectRef}.supabase.co`||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash)reject("Supabase URL does not match the declared staging project");
 if(config.credentialMode!=="user-session")reject("user-session scoped credentials required");
 if(config.writesEnabled!==false)reject("database writes must remain disabled");
 if(config.serverReadEnabled!==false)reject("live server read integration must remain disabled");
 for(const key of FORBIDDEN_KEYS)if(Object.prototype.hasOwnProperty.call(config,key))reject("privileged credentials are not accepted by this harness");
 return Object.freeze({environment:"staging",projectRef:config.projectRef,supabaseOrigin:url.origin,credentialMode:"user-session",writesEnabled:false,serverReadEnabled:false});
}

/** Runs only caller-supplied synthetic fixtures; no built-in network or database client. */
export async function runQueueStagingContractCases({target,invokeRead,cases=[]}={}){
 if(!target||target.environment!=="staging"||target.writesEnabled!==false||target.serverReadEnabled!==false)reject("validated isolated staging target required");
 if(typeof invokeRead!=="function")throw new TypeError("synthetic read adapter required");
 const results=[];
 for(const testCase of cases){
  if(!testCase||typeof testCase.name!=="string"||!testCase.name||typeof testCase.run!=="function")throw new TypeError("invalid test case");
  const result=await testCase.run(invokeRead);
  if(result?.passed!==true)throw new Error(`staging contract case failed: ${testCase.name}`);
  results.push(Object.freeze({name:testCase.name,passed:true}));
 }
 return Object.freeze({environment:"staging",projectRef:target.projectRef,total:results.length,passed:results.length,results:Object.freeze(results)});
}
