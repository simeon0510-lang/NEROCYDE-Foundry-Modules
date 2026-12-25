export function buildCreatureReleaseButton(token,title,labelText) {
  const button = new PIXI.Graphics();
  button.name = `${title} release Р В РІР‚в„ўР вЂ™Р’В· ${token.id}`;
  button.visible = false;
  button.eventMode = "static";
  button.cursor = "pointer";
  const label = new PIXI.Text(labelText, {
    fontFamily: "sans-serif", fontSize: 13, fontWeight: "600", fill: 0xf3ddad
  });
  label.anchor.set(0.5);
  label.eventMode = "none";
  const width = Math.ceil(label.width) + 22;
  button.hitArea = new PIXI.Rectangle(-width / 2, -13, width, 26);
  button.lineStyle(1, 0xb49765).beginFill(0x211c16, 0.96)
    .drawRoundedRect(-width / 2, -13, width, 26, 6).endFill();
  button.addChild(label);
  return canvas.interface.addChild(button);
}
