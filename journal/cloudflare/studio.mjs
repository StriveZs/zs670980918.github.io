// Shared read-only projection for the public host. Never select draft fields here.
const fields="id,published_at as stamp,json_extract(published,'$.title') title,json_extract(published,'$.category') category,json_extract(published,'$.summary') summary"
export async function publicContent(db,path){
 if(path==='sources'){
   const row=await db.prepare('SELECT revision,settings FROM source_policy WHERE id=1').first()
   return {revision:row.revision,settings:JSON.parse(row.settings)}
 }
 if(path==='notes')return (await db.prepare('SELECT '+fields+' FROM manuscripts WHERE removed IS NULL AND published IS NOT NULL ORDER BY published_at DESC,id').all()).results
 if(/^notes\/[0-9a-f-]{36}$/.test(path)){
   const row=await db.prepare('SELECT published,published_at FROM manuscripts WHERE removed IS NULL AND published IS NOT NULL AND id=?').bind(path.slice(6)).first()
   if(row)return {...JSON.parse(row.published),stamp:row.published_at}
 }
 return null
}
