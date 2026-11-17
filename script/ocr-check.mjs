import fs from "node:fs";
import {spawnSync} from "node:child_process";
fs.mkdirSync("runtime/ocr",{recursive:true});
const pdf=Buffer.from(await(await fetch("https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/9116399.pdf")).arrayBuffer());
fs.writeFileSync("runtime/ocr/khanna.pdf",pdf);
spawnSync("pdftoppm",["-f","2","-l","2","-r","150","-png","-singlefile","runtime/ocr/khanna.pdf","runtime/ocr/khanna-page2"],{timeout:30000});
const ocr=spawnSync("tesseract",["runtime/ocr/khanna-page2.png","stdout","--psm","6"],{timeout:30000,maxBuffer:5e6});
console.log(ocr.stdout.toString());
