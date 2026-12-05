'use strict';
const fs=require('node:fs'),L=require('./scan-layout-experimental.js');
const files=JSON.parse(fs.readFileSync(0,'utf8'));
console.log(JSON.stringify(files.map(f=>({id:f.id,...L.readRow(Buffer.from(f.rgb,'base64'),f.w,f.h)}))));
