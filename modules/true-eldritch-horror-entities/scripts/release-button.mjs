export function buildCreatureReleaseButton(token,title,labelText,{icon,tooltip}={}) {
  const button = new PIXI.Graphics();
  button.name = `${title} release Р В Р’В Р Р†Р вЂљРІвЂћСћР В РІР‚в„ўР вЂ™Р’В· ${token.id}`;
  button.visible = false;
  button.eventMode = "static";
  button.cursor = "pointer";
  const label = new PIXI.Text(labelText, {
    fontFamily: "sans-serif", fontSize: 13, fontWeight: "600", fill: 0xf3ddad
  });
  label.anchor.set(0.5);
  label.eventMode = "none";
  const eye = icon === "eye";
  const width = Math.ceil(label.width) + 22 + (eye ? 20 : 0);
  if(eye){
    // The Drowned uses the same brass control styling as the original release
    // button, with a vector eye for immediate distinction. No external asset.
    label.position.x=10;
    const glyph=new PIXI.Graphics();glyph.name="Release Illusion eye";glyph.eventMode="none";
    glyph.lineStyle(1.4,0xf3ddad,.98).moveTo(-8,0).quadraticCurveTo(0,-8,8,0).quadraticCurveTo(0,8,-8,0);
    glyph.beginFill(0xf3ddad,.95).drawCircle(0,0,2.4).endFill();glyph.position.set(-width/2+17,0);
    button.addChild(glyph);
    button.accessible=true;button.accessibleTitle=tooltip??labelText;button.accessibleHint=tooltip??labelText;button.accessibleType="button";
  }
  button.hitArea = new PIXI.Rectangle(-width / 2, -13, width, 26);
  button.lineStyle(1, 0xb49765).beginFill(0x211c16, 0.96)
    .drawRoundedRect(-width / 2, -13, width, 26, 6).endFill();
  button.addChild(label);
  return canvas.interface.addChild(button);
}
