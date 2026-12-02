(function () {
  const page = location.pathname.split("/").pop() || "index.html";
  const links = [["index.html", "Home"], ["radar.html", "Radar"], ["arena.html", "Arena"], ["method.html", "How it works"]];
  const mark = '<img src="favicon.svg" width="36" height="36" alt="">';
  const nav = links.map(([h, t]) => '<a href="' + h + '"' + (page === h ? ' aria-current="page"' : "") + ">" + t + "</a>").join("");
  const hdr = document.querySelector("header.site");
  if (hdr) hdr.innerHTML = '<div class="wrap"><a class="brand" href="index.html">' + mark + '<span>GECKO <b>PIT</b></span></a><nav aria-label="Main">' + nav + "</nav></div>";
  const ftr = document.querySelector("footer.foot");
  if (ftr) ftr.innerHTML = '<div class="wrap"><p>Market data from <a href="https://www.coingecko.com">CoinGecko</a> and <a href="https://www.geckoterminal.com">GeckoTerminal</a>. Gecko Pit is an independent project and is not affiliated with CoinGecko.</p><p>Scores are educational. They show patterns seen in past rug pulls, not a guarantee that a token is safe or a scam. Not financial advice.</p></div>';
})();
