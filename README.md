# Stillwater

A quiet pond to share with strangers, played in the browser. You are a small lantern boat. There is nothing to win.

**[Play it here](https://liuflyingdragon-svg.github.io/stillwater/)**

![Two lantern boats resting beside each other under a green aurora, surrounded by water lilies](screenshot.png)

## What you can do

- **Drift.** Hold the mouse or a finger on the water, or use the arrow keys or WASD.
- **Sing.** Keys 1 to 6 play notes that always sound good together, so any group of strangers can make music.
- **Plant lilies.** They stay for up to a week. The garden is kept by the visitors themselves: everyone carries a copy and hands it to whoever arrives next.
- **Send a wish** up in a paper lantern, or **say** something kind.
- **Rest.** Stay still and a ring of light breathes with you. It follows the clock, so everyone resting is breathing together.

Some things only happen in company. Boats near each other are joined by a thread of light. Rest side by side for a while and a glowing lily grows between you. The great lotuses open fully only when two boats visit together, and they sing back what they hear.

Want it to yourselves? Choose **Open a private pond for friends** and share the link.

## Why it stays friendly

Nobody can type anything. Names, words and wishes all come from fixed lists, and only list positions are sent between players. Anything else is ignored.

## Run it

There is nothing to install or build. Serve the folder and open http://localhost:8000:

```
python -m http.server
```

To put it online with GitHub Pages, go to **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.

## How it works

It is plain HTML, CSS and JavaScript with no game server. [Trystero](https://github.com/dmotz/trystero), loaded from the jsDelivr CDN, uses public relays to introduce browsers, which then talk directly over WebRTC. If a network blocks that, `js/relay.js` passes the same small messages, encrypted, through public MQTT brokers and Nostr relays instead.

| File | What it does |
| --- | --- |
| `js/config.js` | Words, wishes, notes, colours and timings. Start here to change things. |
| `js/main.js` | Movement, controls, the garden and rules of the pond |
| `js/net.js` | Connecting players |
| `js/relay.js` | The backup route for players who can't connect directly |
| `js/scene.js` | Drawing |
| `js/audio.js` | All sound, generated live |

When you change something, raise the number in both `version.txt` and `js/config.js` so open pages pick it up.

## Good to know

- Because browsers connect directly, players' devices can see each other's IP addresses.
- The backup route relies on free public relays, which come with no guarantee. A network that blocks both routes leaves you alone in the pond.
- If you fork this, change `APP_ID` in `js/config.js` so your pond is separate.
- The open pond's garden is run on trust. It has limits, but no server guards it.

## License

[MIT](LICENSE)
