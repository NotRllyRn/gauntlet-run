export const browserFixture = {
  dimensions: [400, 500],
  html: `<!doctype html><style>body{margin:0;background:#ff00ff}#end-modal{position:fixed;inset:0;background:#ff00ff;display:flex;align-items:center;justify-content:center}#end-modal[hidden]{display:none}.paper-card.final{width:400px;height:500px;background:#efeeee;color:#111}</style><section class="view" data-mode="checkout" data-view="game"><div id="board"></div></section><div id="end-modal" hidden><div class="paper-card final"><div id="final-sheet"><div id="f-title"></div><div class="f-total"><span>TOTAL OFF</span><span class="f-amt"></span></div></div></div></div><script>
const now=new Date(),today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
const gameNumber=Math.floor((today-Date.UTC(2023,8,21))/86400000)+2;
const checkoutNum=Math.max(1,gameNumber-1148+1);
localStorage.setItem('checkoutState',JSON.stringify({version:1,gameNumber,productIds:[1257,1258,1259,1260,1261],rounds:[],phase:'guessing',completedAt:null,totalCents:0}));
if(location.search.includes('finish'))setTimeout(()=>{
const diffs=[200,300,150,250,100];
const rounds=diffs.map((diffCents,i)=>({productId:1257+i,name:'Secret Costco Product '+(i+1),short:'ITEM '+(i+1),guessCents:1000+diffCents,actualCents:1000,diffCents}));
localStorage.setItem('checkoutState',JSON.stringify({version:1,gameNumber,productIds:[1257,1258,1259,1260,1261],rounds,phase:'complete',completedAt:new Date().toISOString(),totalCents:1000}));
document.querySelector('#f-title').textContent='DAILY RECEIPT #'+checkoutNum;
document.querySelector('.f-total .f-amt').textContent='$10.00';
document.querySelector('#end-modal').hidden=false;
},1700);
</script>`,
};
