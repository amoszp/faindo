try{ var m=localStorage.getItem('faindo-mode'); if(m==='light'||m==='dark'||m==='system') document.documentElement.dataset.mode=m; }catch(e){}
