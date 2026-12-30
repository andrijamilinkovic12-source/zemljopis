'use strict';
const {trosak}=require('../kapacitet');
const args=process.argv.slice(2).map(Number);
if(args.length!==4 || args.some(v=>!Number.isFinite(v)||v<0)) {
    console.error('Uneti četiri broja redom: GB radnog prostora, besplatni sati, minuti izgradnje, MB klastera.');
    process.exitCode=1;
} else {
    const [gb,sati,minuti,mb]=args;
    const stanje={gb,sati,minuti,mb};
    console.log(JSON.stringify({samoPrenos:trosak(stanje),
        prenosSaBuducimServeromIDiskom:trosak({...stanje,server:7,disk:1})}));
}
