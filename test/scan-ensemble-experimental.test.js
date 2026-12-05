'use strict';
const assert=require('node:assert/strict'),E=require('../tools/scan-ensemble-experimental');let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const perfect=Array(9).fill('X').concat('XXX'),totals=Array.from({length:10},(_,i)=>(i+1)*30),blank=Array(10).fill(''),flags=Array(10).fill('good'),a={marks:perfect,totals,complete:true,flags},partial={marks:blank,totals:[],complete:false,flags};
eq(E.cumulative(perfect),totals);eq(E.cumulative(Array(10).fill('X')),null);eq(E.cumulative(Array(10).fill('9X')),null);eq(E.select(a,a,[]).corroborated,true);eq(E.select(a,a,[]).flags,flags);eq(E.select(partial,a,[]).corroborated,false);eq(E.select(partial,a,[{totals}]).source,'candidate');eq(E.select(partial,a,[{totals}]).corroborated,true);eq(E.select(partial,a,[{totals:totals.slice(1)}]).corroborated,false);eq(E.select(partial,a,[{totals:totals.map((v,i)=>i===9?299:v)}]).corroborated,false);eq(E.select({...a,competing:true},a,[{totals}]).reason,'competing-rows');eq(E.select(a,{...a,competing:true},[]).corroborated,false);eq(E.select(a,a,[{competing:true,totals}]).corroborated,false);eq(E.select({...a,totals:[]},{...a,totals:[]},[]).reason,'unverified-complete-preview');eq(E.select(partial,a,[{totals}]).flags,Array(10).fill('low'));
const other={marks:Array(10).fill('81'),complete:true,flags,totals:Array.from({length:10},(_,i)=>(i+1)*9)};
eq(E.select(a,other,[{totals:other.totals}]).reason,'conflicting-games');
eq(E.select(a,other,[{totals:other.totals}]).corroborated,false);
console.log(n+' ensemble assertions passed');
