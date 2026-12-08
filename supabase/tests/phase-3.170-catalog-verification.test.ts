import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("../staging/phase-3.170-catalog-verification.sql",import.meta.url));
Deno.test("Phase 3.170 catalog evidence is a single read-only SELECT",()=>{
 assertStringIncludes(sql,"select jsonb_build_object(");
 assertStringIncludes(sql,"pg_policies");
 assertStringIncludes(sql,"information_schema.role_table_grants");
 assertStringIncludes(sql,"has_function_privilege");
 assertStringIncludes(sql,"cr_podcast_playlists_v5");
 assertStringIncludes(sql,"cr_podcast_playlist_items_v5");
 assertStringIncludes(sql,"podcast_episodes");
 assert(!/^\s*(insert|update|delete|alter|create|drop|grant|revoke|truncate|call|do)\b/im.test(sql));
 assert(!/\b(insert\s+into|update\s+\w+\s+set|delete\s+from|alter\s+table|create\s+function|drop\s+|grant\s+|revoke\s+|truncate\s+|\bdo\s+\$)/i.test(sql));
});
Deno.test("catalog evidence never includes row data or credentials",()=>{
 for(const token of ["auth.users","access_token","refresh_token","service_role_key","select * from public.cr_podcast_playlists_v5"])assert(!sql.toLowerCase().includes(token.toLowerCase()));
});
