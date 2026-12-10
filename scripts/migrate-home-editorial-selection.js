const fs=require('node:fs/promises');
const path=require('node:path');
const mysql=require('mysql2/promise');
const config=require('../config');
(async()=>{
 const sql=await fs.readFile(path.join(__dirname,'../migrations/20261202_home_editorial_selection.sql'),'utf8');
 if(!process.argv.includes('--apply')){console.log(sql);return;}
 const connection=await mysql.createConnection(config.db);
 try{
  const [columns]=await connection.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='home_slide_selection' AND COLUMN_NAME='target_kind'");
  if(!columns.length)await connection.query(sql);
  console.log('Suporte para reportagens nos destaques aplicado. Escolhas existentes preservadas.');
 }finally{await connection.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
