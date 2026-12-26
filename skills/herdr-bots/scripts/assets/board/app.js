"use strict";
(() => {
  // node_modules/preact/dist/preact.mjs
  var n;
  var t;
  var r;
  var i;
  var f;
  var u;
  var o;
  var e;
  var l;
  var c;
  var a;
  var s;
  var h = /* @__PURE__ */ Symbol.for("pv");
  var p = {};
  var y = [];
  var v = /^m(i|n|o|s|text|space)$/;
  var w = Array.isArray;
  var d = y.slice;
  var _ = Object.assign;
  function g(n2) {
    n2 && n2.parentNode && n2.remove();
  }
  function m(r3, i3, f4, u3, o5) {
    var e3 = { type: r3, props: i3, key: f4, ref: u3, __k: null, __: null, __b: 0, __e: null, __c: null, constructor: h, __v: o5 || ++t, __i: -1, __u: 0 };
    return !o5 && n.vnode && n.vnode(e3), e3;
  }
  function $(n2) {
    return n2.children;
  }
  function x(n2, t3) {
    this.props = n2, this.context = t3, this.__g = 0;
  }
  function S(n2, t3) {
    if (null != t3) {
      for (var r3; t3 < n2.__k.length; t3++) if ((r3 = n2.__k[t3]) && r3.__e) return r3.__e;
      if ("function" != typeof n2.type || n2.props.__P) return null;
    }
    return n2.__ && S(n2.__, n2.__i + 1);
  }
  function C(t3) {
    (8 & t3.__g || (t3.__g |= 8, i.push(t3), u++)) && f == n.debounceRendering || ((f = n.debounceRendering) || queueMicrotask)(j);
  }
  function j() {
    try {
      for (var t3, r3, e3, l3, c3, a7, s17, p3 = 1; i.length; ) if (n.__k && n.__k(), i.length > p3 && i.sort(o), t3 = i.shift(), p3 = i.length, t3 && 8 & t3.__g && (c3 = t3.__P) && (l3 = (r3 = t3.__v).__e, a7 = [], s17 = [], (e3 = _({ constructor: h }, r3)).__v = r3.__v + 1, n.vnode && n.vnode(e3), N(c3, e3, r3, t3.__n, c3.namespaceURI, 32 & r3.__u ? [l3] : null, a7, l3 || S(r3), 32 & r3.__u, s17), e3.__v = r3.__v, e3.__.__k[e3.__i] = e3, B(a7, e3, s17), r3.__ = r3.__e = null, e3.__e != l3)) for (; (e3 = e3.__) && e3.__c && !e3.props.__P; ) e3.__e = null, e3.__k.some(function(n2) {
        return n2 && (e3.__e = n2.__e);
      });
    } finally {
      (u = i.length) && (f || queueMicrotask)(j);
    }
  }
  function L(n2, t3, r3, i3, f4, u3, o5, e3, l3, c3, a7) {
    var s17, h4, v4, d2, _5, g4, k2, b2 = i3.__k || y;
    for (w(t3) || (t3 = [t3]), l3 = H(r3, t3, b2, l3, g4 = t3.length), s17 = 0; s17 < g4; s17++) null != (v4 = r3.__k[s17]) && (h4 = ~v4.__i && b2[v4.__i] || p, v4.__i = s17, k2 = N(n2, v4, h4, f4, u3, o5, e3, l3, c3, a7), d2 = v4.__e, (h4.ref != v4.ref || 8 & h4.__u) && (h4.ref && E(h4.ref, null, v4, h4), v4.ref && a7.push(v4.ref, v4.__c || d2, v4)), _5 = _5 || d2, !(4 & v4.__u) || v4.__v && l3 && l3 == h4.__e && "function" == typeof v4.type ? "function" == typeof v4.type && void 0 !== k2 ? l3 = k2 : d2 && (l3 = d2.nextSibling) : l3 = I(v4, l3, n2, !h4.__v), h4.__ && (h4.__ = h4.__e = null), v4.__u &= -21);
    return r3.__e = _5, l3;
  }
  function H(n2, t3, r3, i3, f4) {
    var u3, o5, e3, l3, c3, a7, s17, p3, y3, v4 = r3.length, d2 = v4, _5 = 0, g4 = 0, k2 = n2.__k = Array(f4);
    for (u3 = 0; u3 < f4; u3++) null != (o5 = t3[u3]) && "boolean" != typeof o5 && "function" != typeof o5 ? ("object" != typeof o5 || o5.constructor === String ? o5 = k2[u3] = m(null, o5) : w(o5) ? o5 = k2[u3] = m($, { children: o5 }) : o5.constructor === h && o5.__b ? o5 = k2[u3] = m(o5.type, o5.props, o5.key, o5.ref, o5.__v) : k2[u3] = o5, l3 = u3 + _5, o5.__ = n2, o5.__b = n2.__b + 1, e3 = null, ~(c3 = o5.__i = A(o5, r3, l3, d2)) && (d2--, (e3 = r3[c3]) && (e3.__u |= 2)), e3 && e3.__v ? (o5.__u |= 16, c3 == l3 - 1 ? _5-- : c3 == l3 + 1 ? _5++ : c3 != l3 && (c3 > l3 ? _5-- : _5++, g4 = 1)) : (~c3 || (f4 > v4 ? _5-- : f4 < v4 && _5++), "function" != typeof o5.type && (o5.__u |= 4))) : k2[u3] = null;
    if (g4) {
      for (a7 = [], s17 = [], u3 = 0; u3 < f4; u3++) if ((o5 = k2[u3]) && 16 & o5.__u) {
        for (_5 = 0, p3 = a7.length; _5 < p3; ) a7[y3 = _5 + p3 >> 1] < o5.__i ? _5 = y3 + 1 : p3 = y3;
        a7[_5] = o5.__i, s17[u3] = _5 + 1;
      }
      for (_5 = a7.length; u3--; ) s17[u3] && (s17[u3] == _5 ? _5-- : k2[u3].__u |= 4);
    }
    if (d2) for (u3 = 0; u3 < v4; u3++) !(e3 = r3[u3]) || 2 & e3.__u || (e3.__e == i3 && (i3 = S(e3)), F(e3, e3));
    return i3;
  }
  function I(n2, t3, r3, i3) {
    var f4, u3, o5, e3, l3;
    if ("function" == typeof n2.type) {
      if (n2.props.__P) return t3;
      if (f4 = n2.__k) for (u3 = 0; u3 < f4.length; u3++) (o5 = f4[u3]) && (o5.__ = n2, t3 = I(o5, t3, r3, false));
      return t3;
    }
    for (t3 && !t3.parentNode && (t3 = S(n2)) && !t3.parentNode && (t3 = null), e3 = n2.__e, l3 = t3; l3 && 8 == l3.nodeType; ) l3 = l3.nextSibling;
    for (e3 != l3 && (!i3 && r3.moveBefore && e3.parentNode ? r3.moveBefore(e3, t3) : r3.insertBefore(e3, t3 || null)), t3 = e3; (t3 = t3 && t3.nextSibling) && 8 == t3.nodeType && !t3.data.startsWith("$s"); ) ;
    return t3;
  }
  function A(n2, t3, r3, i3) {
    var f4, u3 = n2.key, o5 = n2.type, e3 = t3[r3], l3 = e3 && !(2 & e3.__u);
    if (null === e3 && null == u3 || l3 && u3 == e3.key && o5 == e3.type) return r3;
    if (i3 > (l3 ? 1 : 0)) {
      for (f4 = r3 - 1; f4 >= 0; f4--) if ((e3 = t3[f4]) && !(2 & e3.__u) && u3 == e3.key && o5 == e3.type) return f4;
      for (f4 = r3 + 1; f4 < t3.length; f4++) if ((e3 = t3[f4]) && !(2 & e3.__u) && u3 == e3.key && o5 == e3.type) return f4;
    }
    return -1;
  }
  function O(n2, t3, r3) {
    null == r3 && (r3 = ""), "-" == t3[0] ? n2.setProperty(t3, r3) : n2[t3] = r3;
  }
  function P(n2, t3, r3, i3, f4) {
    var u3, o5;
    if ("style" == t3) if ("string" == typeof r3) n2.style.cssText = r3;
    else {
      if ("string" == typeof i3 && (n2.style.cssText = i3 = ""), i3) for (t3 in i3) r3 && t3 in r3 || O(n2.style, t3);
      if (r3) for (t3 in r3) i3 && r3[t3] === i3[t3] || O(n2.style, t3, r3[t3]);
    }
    else if ("o" == t3[0] && "n" == t3[1]) "function" != typeof r3 && (r3 = null), (n2.__e || (n2.__e = {}))[t3] = r3, r3 && "function" == typeof i3 || (o5 = a[t3] || (a[t3] = T(t3)), (n2.__a || (n2.__a = {}))[t3] = c, u3 = t3 != (t3 = t3.replace(l, "$1")), (t3 = t3.slice(2))[0] < "a" && (t3 = t3.toLowerCase()), r3 ? n2.addEventListener(t3, o5, u3) : n2.removeEventListener(t3, o5, u3));
    else {
      if ("http://www.w3.org/2000/svg" == f4) t3 = t3.replace(/xlink(H|:h)/, "h").replace(/sName$/, "s");
      else if ("width" != t3 && "height" != t3 && "href" != t3 && "list" != t3 && "form" != t3 && "tabIndex" != t3 && "download" != t3 && "rowSpan" != t3 && "colSpan" != t3 && "role" != t3 && "popover" != t3 && t3 in n2) try {
        return void (n2[t3] = null == r3 ? "" : r3);
      } catch (n3) {
      }
      if ("function" == typeof r3) return;
      null == r3 || false === r3 && "-" != t3[4] ? n2.removeAttribute(t3) : n2.setAttribute(t3, "popover" == t3 && 1 == r3 ? "" : r3);
    }
  }
  function T(t3) {
    return function(r3) {
      var i3 = this.__e;
      if (i3) {
        if (i3 = i3[t3], null == r3[e]) r3[e] = c++;
        else if (r3[e] < this.__a[t3]) return;
        return i3(n.event ? n.event(r3) : r3);
      }
    };
  }
  function N(t3, r3, i3, f4, u3, o5, e3, l3, c3, a7) {
    var s17, p3, v4, w3, d2, k2, b2, m3, M2, C4, j4, H4, I2, q3, A3, O4, P3, T2, N2 = r3.type;
    if (r3.constructor !== h) return null;
    128 & i3.__u && (c3 = 32 & i3.__u, s17 = i3.__c.__z) && (r3.__u |= c3, p3 = o5 = [], 8 == s17.nodeType ? l3 = V(s17, o5) : o5.push(s17), l3 = o5[0] || l3), (s17 = n.__b) && s17(r3);
    n: if ("function" == typeof N2) {
      v4 = e3.length;
      try {
        if (m3 = r3.props, M2 = (s17 = N2.prototype) && s17.render, C4 = (s17 = N2.contextType) && f4[s17.__c], j4 = s17 ? C4 ? C4.props.value : s17.__ : f4, (w3 = i3.__c) ? (r3.__c = w3, 2 & w3.__g && (w3.__g |= 1)) : (M2 ? r3.__c = w3 = new N2(m3, j4) : (r3.__c = w3 = new x(m3, j4), w3.constructor = N2, w3.render = G), C4 && C4.sub(w3), w3.state || (w3.state = {}), w3.__n = f4, w3.__g |= 8, w3.__h = [], w3.__k = []), M2 && (w3.__s || (w3.__s = w3.state), N2.getDerivedStateFromProps && (w3.__s == w3.state && (w3.__s = _({}, w3.__s)), _(w3.__s, N2.getDerivedStateFromProps(m3, w3.__s)))), d2 = w3.props, k2 = w3.state, w3.__v = r3, i3.__c) {
          if (m3 !== d2 && M2 && !N2.getDerivedStateFromProps && w3.componentWillReceiveProps && w3.componentWillReceiveProps(m3, j4), r3.__v == i3.__v && !(8 & w3.__g) || !(4 & w3.__g) && w3.shouldComponentUpdate && false === w3.shouldComponentUpdate(m3, w3.__s, j4)) {
            r3.__v != i3.__v && (w3.props = m3, w3.state = w3.__s, w3.__g &= -9), r3.__e = i3.__e, r3.__k = i3.__k, r3.__k.some(function(n2) {
              n2 && (n2.__ = r3);
            }), y.push.apply(w3.__h, w3.__k), w3.__k = [], w3.__h.length && e3.push(w3), l3 = S(i3);
            break n;
          }
          w3.componentWillUpdate && w3.componentWillUpdate(m3, w3.__s, j4), M2 && w3.componentDidUpdate && w3.__h.push(function() {
            w3.componentDidUpdate(d2, k2, b2);
          });
        } else M2 && !N2.getDerivedStateFromProps && w3.componentWillMount && w3.componentWillMount(), M2 && w3.componentDidMount && w3.__h.push(w3.componentDidMount);
        w3.context = j4, w3.props = m3, w3.__P = t3, w3.__g &= -5, H4 = n.__r, I2 = M2 ? 1 : 25;
        do {
          w3.__g &= -9, H4 && H4(r3), s17 = w3.render(w3.props, w3.state = w3.__s, w3.context);
        } while (8 & w3.__g && --I2);
        M2 && (y.push.apply(w3.__h, w3.__k), w3.__k = []), w3.state = w3.__s, w3.getChildContext && (f4 = _({}, f4, w3.getChildContext())), M2 && i3.__c && w3.getSnapshotBeforeUpdate && (b2 = w3.getSnapshotBeforeUpdate(d2, k2)), q3 = s17 && s17.type === $ && null == s17.key ? s17.props.children : s17, m3.__P && (s17 = l3, u3 = (t3 = m3.__P).namespaceURI, c3 = o5 = null, i3.props && i3.props.__P != t3 && (i3.__k.some(function(n2) {
          n2 && F(n2, n2);
        }), i3.__k = null), l3 = i3.__k && S(i3, 0)), l3 = L(t3, q3, r3, i3, f4, u3, o5, e3, l3, c3, a7), m3.__P && (r3.__e = null, l3 = s17), r3.__u &= -161, p3 && p3.some(g), w3.__h.length && e3.push(w3), 1 & w3.__g && (w3.__g &= -4);
      } catch (t4) {
        if (e3.length = v4, r3.__v = null, c3 || o5) if (t4 && t4.then) {
          if (r3.__u |= 128 | c3, o5) {
            for (~(P3 = o5.indexOf(l3 || void 0)) || (P3 = o5.length); (T2 = o5[P3 - 1]) && 8 == T2.nodeType; ) P3--;
            for (; P3 < o5.length; P3++) if (T2 = o5[P3]) if (o5[P3] = null, A3) {
              if (T2 == O4) break;
            } else {
              if (8 != T2.nodeType) break;
              T2.data.startsWith("$s") && (O4 = V(A3 = T2));
            }
          }
          if (!A3) {
            for (; l3 && 8 == l3.nodeType && l3.nextSibling; ) l3 = l3.nextSibling;
            A3 = l3;
          }
          (s17 = V(A3 = r3.__c.__z || (r3.__c.__z = A3))) ? (r3.__e = A3, l3 = s17) : r3.__e = l3, l3 = l3 && l3.nextSibling;
        } else o5 && o5.some(g);
        else r3.__e = i3.__e;
        r3.__k || (r3.__k = i3.__k || []), r3.__k.some(function(n2) {
          n2 && (n2.__ = r3);
        }), t4 && t4.then || z(r3), (s17 = i3.__c) && s17.__v != r3 && ((r3.__c = s17).__v = r3), n.__e(t4, r3, i3);
      }
    } else l3 = r3.__e = D(i3.__e, r3, i3, f4, u3, o5, e3, c3, a7, t3);
    return (s17 = n.diffed) && s17(r3), l3;
  }
  function V(n2, t3) {
    if (n2 && 8 == n2.nodeType && n2.data.startsWith("$s")) for (var r3 = 1; n2 = n2.nextSibling; ) {
      if (8 == n2.nodeType) {
        if (n2.data.startsWith("$s")) r3++;
        else if (n2.data.startsWith("/$s") && !--r3) return n2;
      }
      t3 && t3.push(n2);
    }
  }
  function z(n2) {
    n2 && (n2.__c && (n2.__c.__g |= 4), n2.__k && n2.__k.some(z));
  }
  function B(t3, r3, i3) {
    for (var f4 = 0; f4 < i3.length; ) E(i3[f4++], i3[f4++], i3[f4++]);
    n.__c && n.__c(r3, t3), t3.some(function(r4) {
      try {
        t3 = r4.__h, r4.__h = [], t3.some(function(n2) {
          n2.call(r4);
        });
      } catch (t4) {
        n.__e(t4, r4.__v);
      }
    });
  }
  function D(t3, r3, i3, f4, u3, o5, e3, l3, c3, a7) {
    var s17, h4, y3, w3, _5, k2, b2, m3, M2 = i3.props || p, $3 = r3.props, x3 = r3.type;
    if ("svg" == x3 ? u3 = "http://www.w3.org/2000/svg" : "math" == x3 ? u3 = "http://www.w3.org/1998/Math/MathML" : u3 || (u3 = "http://www.w3.org/1999/xhtml"), o5) {
      for (s17 = 0; s17 < o5.length; s17++) if ((_5 = o5[s17]) && (x3 ? _5.localName == x3 : 3 == _5.nodeType)) {
        t3 = _5, o5[s17] = null;
        break;
      }
    }
    if (!t3) {
      if (m3 = a7.ownerDocument || document, !x3) return m3.createTextNode($3);
      t3 = m3.createElementNS(u3, x3, $3.is ? $3 : a7), l3 && (n.__m && n.__m(r3, o5), l3 = false), o5 = null;
    }
    if (x3) {
      if (a7 = "template" == x3 && t3.content || t3, o5 = "textarea" == x3 && null != $3.defaultValue ? null : o5 && d.call(a7.childNodes), !l3 && o5) for (M2 = {}, s17 = 0; s17 < t3.attributes.length; s17++) M2[(_5 = t3.attributes[s17]).name] = _5.value;
      for (s17 in M2) _5 = M2[s17], "dangerouslySetInnerHTML" == s17 ? y3 = _5 : "children" == s17 || s17 in $3 || "value" == s17 && "defaultValue" in $3 || "checked" == s17 && "defaultChecked" in $3 || P(t3, s17, null, _5, u3);
      for (s17 in $3) _5 = $3[s17], "children" == s17 ? w3 = _5 : "dangerouslySetInnerHTML" == s17 ? h4 = _5 : "value" == s17 ? k2 = _5 : "checked" == s17 ? b2 = _5 : l3 && "function" != typeof _5 || M2[s17] === _5 || P(t3, s17, _5, M2[s17], u3);
      h4 ? (l3 || y3 && (h4.__html == y3.__html || h4.__html == t3.innerHTML) || (t3.innerHTML = h4.__html), r3.__k = []) : (y3 && (t3.textContent = ""), ("foreignObject" == x3 || "http://www.w3.org/1998/Math/MathML" == u3 && v.test(x3)) && (u3 = "http://www.w3.org/1999/xhtml"), L(a7, w3, r3, i3, f4, u3, o5, e3, o5 ? o5[0] : i3.__k && S(i3, 0), l3, c3), o5 && o5.some(g)), l3 && "textarea" != x3 || (s17 = "value", "progress" == x3 && null == k2 ? t3.removeAttribute(s17) : null == k2 || k2 === t3[s17] && ("progress" != x3 || k2) || P(t3, s17, k2, M2[s17], u3), s17 = "checked", null != b2 && b2 != t3[s17] && P(t3, s17, b2, M2[s17], u3));
    } else M2 === $3 || l3 && t3.data == $3 || (t3.data = $3);
    return t3;
  }
  function E(t3, r3, i3, f4) {
    try {
      "function" == typeof t3 ? r3 ? r3.__x = t3(r3) || 1 : f4 && (f4 = f4.__c || f4.__e) && (r3 = f4.__x) && (f4.__x = null, "function" == typeof r3 ? r3() : t3(null)) : t3.current = r3;
    } catch (t4) {
      n.__e(t4, i3);
    }
  }
  function F(t3, r3, i3) {
    var f4, u3, o5, e3;
    if (n.unmount && n.unmount(t3), !(f4 = t3.ref) || f4.current && f4.current != t3.__e || E(f4, null, r3, t3), f4 = t3.__c) {
      if (f4.componentWillUnmount) try {
        f4.componentWillUnmount();
      } catch (t4) {
        n.__e(t4, r3);
      }
      f4.__P = f4.__n = null;
    }
    if (f4 = t3.__k) for (e3 = 0; e3 < f4.length; e3++) f4[e3] && F(f4[e3], r3, "function" != typeof t3.type || i3 && !t3.props.__P);
    i3 || ((f4 = t3.__c) && (f4 = f4.__z) && (u3 = V(f4, o5 = [])) && (f4 == t3.__e && o5.some(g), g(u3), g(f4)), g(t3.__e)), t3.__e = t3.__c = t3.__ = null;
  }
  function G(n2, t3, r3) {
    return this.constructor(n2, r3);
  }
  function J(t3, r3) {
    var i3, f4, u3, o5;
    n.__ && n.__(t3, r3), 9 == r3.nodeType && (r3 = r3.documentElement), f4 = (i3 = t3 && 32 & t3.__u) ? null : r3.__k, r3.__k = m($, { children: [t3] }), u3 = [], o5 = [], N(r3, r3.__k, f4 || p, p, r3.namespaceURI, f4 ? null : r3.firstChild ? d.call(r3.childNodes) : null, u3, f4 ? f4.__e : r3.firstChild, i3, o5), B(u3, r3.__k, o5), r3.__k.props.children = null;
  }
  n = { __e: function(n2, t3, r3, i3) {
    for (var f4, o5, e3; t3 = t3.__; ) if ((f4 = t3.__c) && (t3 = f4.__v) && !(1 & f4.__g)) {
      f4.__g |= 4;
      try {
        if ((e3 = (o5 = f4.constructor) && o5.getDerivedStateFromError) && f4.setState(o5.getDerivedStateFromError(n2)), f4.componentDidCatch && (f4.componentDidCatch(n2, i3 || {}), e3 = 1), e3 && 8 & f4.__g) return void (f4.__g |= 2);
      } catch (t4) {
        n2 = t4;
      }
    }
    throw u = 0, n2;
  } }, t = 0, r = function(n2) {
    return null != n2 && n2.constructor === h;
  }, x.prototype.setState = function(n2, t3) {
    var r3 = this.__s;
    r3 && r3 != this.state || (r3 = this.__s = _({}, this.state)), "function" == typeof n2 && (n2 = n2(_({}, r3), this.props)), n2 && (_(r3, n2), this.__v && (t3 && this.__k.push(t3), C(this)));
  }, x.prototype.forceUpdate = function(n2) {
    this.__v && (this.__g |= 4, n2 && this.__h.push(n2), C(this));
  }, x.prototype.render = $, i = [], u = 0, o = function(n2, t3) {
    return n2.__v.__b - t3.__v.__b;
  }, e = /* @__PURE__ */ Symbol(), l = /(PointerCapture)$|Capture$/i, c = 0, a = {}, s = 0;

  // node_modules/preact/hooks/dist/hooks.mjs
  var t2;
  var r2;
  var u2;
  var o2 = Object.is;
  var i2 = 0;
  var f2 = [];
  var c2 = [];
  var e2 = n;
  var a2 = e2.__r;
  var v2 = e2.diffed;
  var l2 = e2.__c;
  var h2 = e2.unmount;
  function m2(n2) {
    var u3 = t2++;
    e2.__h && e2.__h(r2, u3, i2 || n2), i2 = 0;
    var o5 = r2.__H || (r2.__H = { __: [], __h: [] });
    return o5.__[u3] || (o5.__[u3] = {});
  }
  function s2(n2) {
    return i2 = 1, p2(D2, n2);
  }
  function p2(n2, t3, u3) {
    var i3, f4 = m2(2);
    return f4.t = n2, f4.__c || (f4.__ = [u3 ? u3(t3) : D2(void 0, t3), function(n3) {
      var t4 = (f4.__N || f4.__)[0], r3 = f4.t(t4, n3);
      o2(t4, r3) || (f4.__N = [r3, f4.__[1]], f4.__c.setState({}));
    }], f4.__c = r2, r2.__f || (r2.__f = true, r2.shouldComponentUpdate = (i3 = r2.shouldComponentUpdate, function(n3, t4, r3) {
      var u4 = this.__H;
      if (!u4) return true;
      var f5 = false, c3 = this.props != n3;
      if (u4.__.some(function(n4) {
        n4.__N && (f5 = true, o2(n4.__[0], n4.__N[0]) || (c3 = true));
      }), i3) {
        var e3 = i3.call(this, n3, t4, r3);
        return f5 ? e3 || c3 : e3;
      }
      return !f5 || c3;
    }))), f4.__;
  }
  function y2(n2, t3) {
    var u3 = m2(3);
    !e2.__s && C2(u3.__H, t3) && (u3.__P = true, u3.__ = n2, u3.u = t3, r2.__H.__h.push(u3));
  }
  function _2(n2) {
    return i2 = 5, A2(function() {
      return { current: n2 };
    }, []);
  }
  function A2(n2, t3) {
    var r3 = m2(7);
    return C2(r3.__H, t3) && (r3.__ = n2(), r3.__H = t3), r3.__;
  }
  function x2(n2) {
    for (var t3, r3 = [], u3 = function() {
      try {
        z2(t3);
      } catch (u4) {
        n2 ? e2.__e(u4, { __: (t3 = t3.__P) && t3.__v }) : (t3.__c = function() {
          throw u4;
        }, r3.push(t3));
      }
    }; t3 = c2.shift(); ) u3();
    c2 = r3;
  }
  function O2() {
    var n2;
    do {
      for (x2(1); n2 = f2.shift(); ) {
        var t3 = n2.__H;
        if (n2.__P && t3) try {
          t3.__h.some(z2), t3.__h.some(B2), t3.__h = [];
        } catch (r3) {
          t3.__h = [], e2.__e(r3, n2.__v);
        }
      }
    } while (c2.length);
  }
  e2.__k = x2, e2.__r = function(n2) {
    a2 && a2(n2);
    var u3 = n2.__c, o5 = u3.__H;
    o5 && (r2 == u3 ? u3.__h = [] : (o5.__h.some(z2), o5.__h.some(B2)), o5.__h = [], o5.__.some(function(n3) {
      n3.__N && (n3.__ = n3.__N), n3.u = n3.__N = void 0;
    })), r2 = u3, t2 = 0;
  }, e2.diffed = function(n2) {
    v2 && v2(n2);
    var t3 = n2.__c;
    t3 && t3.__H && (t3.__H.__h.length && k(f2.push(t3)), t3.__H.__.some(function(n3) {
      n3.u && (n3.__H = n3.u);
    })), r2 = null;
  }, e2.__c = function(n2, t3) {
    t3.some(function(n3) {
      try {
        n3.__h.some(z2), n3.__h = n3.__h.filter(function(n4) {
          return !n4.__ || B2(n4);
        });
      } catch (t4) {
        n3.__h = [function() {
          throw t4;
        }];
      }
    }), l2 && l2(n2, t3);
  }, e2.unmount = function(n2) {
    h2 && h2(n2);
    var t3, r3, u3 = n2.__c;
    u3 && u3.__H && (u3.__H.__.some(function(u4) {
      try {
        if (u4.__P && u4.__c) {
          if (void 0 === r3) {
            for (r3 = n2.__; r3 && (!r3.__c || !r3.__c.__P); ) r3 = r3.__;
            r3 = r3 && r3.__c;
          }
          u4.__P = r3, k(c2.push(u4));
        } else z2(u4);
      } catch (n3) {
        t3 = n3;
      }
    }), u3.__H = void 0, t3 && e2.__e(t3, u3.__v));
  };
  var P2 = "function" == typeof requestAnimationFrame;
  function g2(n2) {
    var t3 = function() {
      clearTimeout(r3), P2 && cancelAnimationFrame(u3), setTimeout(n2);
    }, r3 = setTimeout(t3, 35), u3 = P2 && requestAnimationFrame(t3);
  }
  function k(n2) {
    1 != n2 && u2 == e2.requestAnimationFrame || ((u2 = e2.requestAnimationFrame) || g2)(O2);
  }
  function z2(n2) {
    var t3 = n2.__c;
    "function" == typeof t3 && (n2.__c = void 0, t3());
  }
  function B2(n2) {
    n2.__c = n2.__();
  }
  function C2(n2, t3) {
    return !n2 || n2.length != t3.length || t3.some(function(t4, r3) {
      return !o2(t4, n2[r3]);
    });
  }
  function D2(n2, t3) {
    return "function" == typeof t3 ? t3(n2) : t3;
  }

  // src/board-ui/shared/lib/hash.ts
  function parseHashParam(hash, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`(?:^#|&)${escaped}=([^&]+)`).exec(hash || "");
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  function parseHashItem() {
    return parseHashParam(window.location.hash || "", "item");
  }
  function parseHashArtifact() {
    return parseHashParam(window.location.hash || "", "artifact");
  }
  function artifactHash(id) {
    return `#artifact=${encodeURIComponent(id)}`;
  }

  // src/board-ui/shared/lib/path.ts
  function baseName(path) {
    const parts = String(path ?? "").split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || path || "-";
  }

  // node_modules/preact/jsx-runtime/dist/jsxRuntime.mjs
  var f3 = /* @__PURE__ */ Symbol.for("pv");
  var o3 = 0;
  function a3(t3, e3, n2, u3, a7, i3) {
    e3 || (e3 = {});
    var c3, l3, p3 = e3;
    if ("ref" in p3 && "function" != typeof t3) for (l3 in p3 = {}, e3) "ref" == l3 ? c3 = e3[l3] : p3[l3] = e3[l3];
    var s17 = { type: t3, props: p3, key: n2, ref: c3, __k: null, __: null, __b: 0, __e: null, __c: null, constructor: f3, __v: --o3, __i: -1, __u: 0 };
    return (a7 || i3) && (s17.__source = a7, s17.__self = i3), n.vnode && n.vnode(s17), s17;
  }

  // src/board-ui/shared/ui/Icon.tsx
  var ICONS = {
    terminal: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("rect", { x: "1.75", y: "2.5", width: "12.5", height: "11", rx: "2" }),
      /* @__PURE__ */ a3("path", { d: "M4.75 6.25L7 8.25 4.75 10.25" }),
      /* @__PURE__ */ a3("path", { d: "M8.5 10.25h2.75" })
    ] }),
    inbox: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M2.25 9.5l1.5-6h8.5l1.5 6v3.25a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1V9.5z" }),
      /* @__PURE__ */ a3("path", { d: "M2.25 9.5h3.25l1 1.75h3l1-1.75h3.25" })
    ] }),
    kanban: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("rect", { x: "2", y: "2.5", width: "3.2", height: "10.5", rx: "0.8" }),
      /* @__PURE__ */ a3("rect", { x: "6.4", y: "2.5", width: "3.2", height: "7", rx: "0.8" }),
      /* @__PURE__ */ a3("rect", { x: "10.8", y: "2.5", width: "3.2", height: "9", rx: "0.8" })
    ] }),
    layers: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M8 2.25L14 5.5 8 8.75 2 5.5 8 2.25z" }),
      /* @__PURE__ */ a3("path", { d: "M2 8.25L8 11.5 14 8.25" }),
      /* @__PURE__ */ a3("path", { d: "M2 10.75L8 14 14 10.75" })
    ] }),
    artifact: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M8 2.25l5.25 2.75v6L8 13.75 2.75 11V5L8 2.25z" }),
      /* @__PURE__ */ a3("path", { d: "M2.75 5L8 7.75 13.25 5" }),
      /* @__PURE__ */ a3("path", { d: "M8 7.75v6" })
    ] }),
    chevronLeft: /* @__PURE__ */ a3("path", { d: "M10 4L6 8l4 4" }),
    chevronRight: /* @__PURE__ */ a3("path", { d: "M6 4l4 4-4 4" }),
    file: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M4 2h5.25L12.5 5.25V13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" }),
      /* @__PURE__ */ a3("path", { d: "M9 2v3.5h3.5" }),
      /* @__PURE__ */ a3("path", { d: "M5.5 8.5h5M5.5 11h3.5" })
    ] }),
    copy: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.4" }),
      /* @__PURE__ */ a3("path", { d: "M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" })
    ] }),
    refresh: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M13.25 8a5.25 5.25 0 1 1-1.35-3.5" }),
      /* @__PURE__ */ a3("path", { d: "M13.25 2.75v2.75H10.5" })
    ] }),
    stop: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("circle", { cx: "8", cy: "8", r: "5.75" }),
      /* @__PURE__ */ a3("rect", { x: "5.75", y: "5.75", width: "4.5", height: "4.5", rx: "0.6", fill: "currentColor", stroke: "none" })
    ] }),
    pause: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("rect", { x: "4", y: "2.75", width: "2.75", height: "10.5", rx: "0.9" }),
      /* @__PURE__ */ a3("rect", { x: "9.25", y: "2.75", width: "2.75", height: "10.5", rx: "0.9" })
    ] }),
    trash: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M2.75 4.25h10.5" }),
      /* @__PURE__ */ a3("path", { d: "M6 4.25V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.25" }),
      /* @__PURE__ */ a3("path", { d: "M4.25 4.25l.6 8.5a1 1 0 0 0 1 .95h4.3a1 1 0 0 0 1-.95l.6-8.5" })
    ] }),
    close: /* @__PURE__ */ a3("path", { d: "M4 4l8 8M12 4l-8 8" }),
    send: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M14 2.5L7.5 9" }),
      /* @__PURE__ */ a3("path", { d: "M14 2.5l-4.25 11-2.25-4.5L3 6.75 14 2.5z" })
    ] }),
    forward: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M9.5 3.5L13.5 7.5 9.5 11.5" }),
      /* @__PURE__ */ a3("path", { d: "M2.5 12.5v-1a4 4 0 0 1 4-4h7" })
    ] }),
    alert: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M8 2.25L14 13H2L8 2.25z" }),
      /* @__PURE__ */ a3("path", { d: "M8 6.5v3" }),
      /* @__PURE__ */ a3("circle", { cx: "8", cy: "11.2", r: "0.6", fill: "currentColor", stroke: "none" })
    ] }),
    check: /* @__PURE__ */ a3("path", { d: "M3.25 8.5l3 3 6.5-6.75" }),
    checkCircle: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("circle", { cx: "8", cy: "8", r: "5.75" }),
      /* @__PURE__ */ a3("path", { d: "M5.5 8.25l1.75 1.75 3.5-3.75" })
    ] }),
    arrowUpRight: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("path", { d: "M5 11L11 5" }),
      /* @__PURE__ */ a3("path", { d: "M6 5h5v5" })
    ] }),
    zoomIn: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("circle", { cx: "7.25", cy: "7.25", r: "4.5" }),
      /* @__PURE__ */ a3("path", { d: "M10.75 10.75L14 14" }),
      /* @__PURE__ */ a3("path", { d: "M7.25 5.25v4M5.25 7.25h4" })
    ] }),
    zoomOut: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("circle", { cx: "7.25", cy: "7.25", r: "4.5" }),
      /* @__PURE__ */ a3("path", { d: "M10.75 10.75L14 14" }),
      /* @__PURE__ */ a3("path", { d: "M5.25 7.25h4" })
    ] }),
    maximize: /* @__PURE__ */ a3($, { children: /* @__PURE__ */ a3("path", { d: "M2.75 6V2.75H6M10 2.75h3.25V6M13.25 10v3.25H10M6 13.25H2.75V10" }) }),
    chevronDown: /* @__PURE__ */ a3("path", { d: "M4 6l4 4 4-4" }),
    branch: /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("circle", { cx: "4.5", cy: "3.75", r: "1.5" }),
      /* @__PURE__ */ a3("circle", { cx: "4.5", cy: "12.25", r: "1.5" }),
      /* @__PURE__ */ a3("circle", { cx: "11.5", cy: "6", r: "1.5" }),
      /* @__PURE__ */ a3("path", { d: "M4.5 5.25v5.5" }),
      /* @__PURE__ */ a3("path", { d: "M11.5 7.5c0 2.25-2 3.25-7 3.25" })
    ] })
  };
  function Icon({ name, size = 14, class: extra }) {
    return /* @__PURE__ */ a3(
      "svg",
      {
        class: `inline-block shrink-0 align-[-2px]${extra ? ` ${extra}` : ""}`,
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.5",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true",
        children: ICONS[name]
      }
    );
  }

  // src/board-ui/shared/ui/Toast.tsx
  function Toast({ toast }) {
    if (!toast) return null;
    return /* @__PURE__ */ a3(
      "div",
      {
        class: `fixed right-5 bottom-[18px] z-[90] inline-flex max-w-[calc(100vw-32px)] items-center gap-2 rounded-md border px-[14px] py-[9px] text-[13px] font-medium shadow-[0_10px_28px_rgba(0,0,0,0.28)] ${toast.kind === "error" ? "border-[#7f1d1d] bg-[#3b1214] text-[#f3f6fa]" : "border-[#2b3646] bg-[#141a24] text-[#f3f6fa]"}`,
        role: "status",
        "aria-live": "polite",
        children: [
          /* @__PURE__ */ a3(Icon, { name: toast.kind === "error" ? "alert" : "checkCircle", size: 15 }),
          /* @__PURE__ */ a3("span", { children: toast.message })
        ]
      },
      toast.id
    );
  }

  // src/board-ui/entities/ask-item/model.ts
  function itemKey(item) {
    return `${item.home}|${item.id}`;
  }
  function deliveryStatus(item) {
    return item.delivery?.status ?? "pending";
  }
  function isOpenItem(item) {
    return item.status === "open";
  }
  function isDelivering(item) {
    return deliveryStatus(item) === "delivering";
  }
  function isFailedItem(item) {
    return deliveryStatus(item) === "delivery_failed";
  }
  function isArchivedItem(item) {
    return !isOpenItem(item) && !isDelivering(item) && !isFailedItem(item);
  }
  function sortItems(list) {
    return list.slice().sort((a7, b2) => {
      const byTime = String(b2.createdAt).localeCompare(String(a7.createdAt));
      return byTime || String(a7.id).localeCompare(String(b2.id));
    });
  }
  function itemDotClass(item) {
    if (isOpenItem(item)) return "warn";
    if (isDelivering(item)) return "working pulse";
    if (isFailedItem(item)) return "danger";
    return "idle";
  }
  function itemStatusText(item) {
    if (isOpenItem(item)) return "\u5F85\u56DE\u7B54";
    if (isDelivering(item)) return "\u6295\u9012\u4E2D";
    if (isFailedItem(item)) return "\u6295\u9012\u5931\u8D25";
    return "\u5DF2\u9001\u8FBE";
  }
  function selectInboxBuckets(items, selectedWorkspace, view) {
    const filtered = items.filter((item) => selectedWorkspace === "all" || item.home === selectedWorkspace);
    const inbox = filtered.filter((item) => isOpenItem(item) || isDelivering(item));
    const failed = filtered.filter(isFailedItem);
    const archived = filtered.filter(isArchivedItem);
    const list = view === "failed" ? failed : view === "archived" ? archived : view === "all" ? filtered : inbox;
    const heading = view === "failed" ? "\u6295\u9012\u5F02\u5E38" : view === "archived" ? "\u5DF2\u5F52\u6863" : view === "all" ? "\u5168\u90E8\u6761\u76EE" : "\u5F85\u51B3\u6536\u4EF6\u7BB1";
    return { filtered, inbox, failed, archived, list, heading };
  }
  function viewForItem(item) {
    return isFailedItem(item) ? "failed" : isOpenItem(item) || isDelivering(item) ? "inbox" : "archived";
  }

  // src/board-ui/entities/artifact/model.ts
  function artifactKey(artifact) {
    return `${artifact.home}|${artifact.id}`;
  }
  function compareArtifacts(a7, b2) {
    return String(b2.updatedAt ?? "").localeCompare(String(a7.updatedAt ?? "")) || String(a7.home ?? "").localeCompare(String(b2.home ?? "")) || String(a7.id ?? "").localeCompare(String(b2.id ?? ""));
  }
  function sortArtifacts(list) {
    return list.slice().sort(compareArtifacts);
  }
  function artifactKindLabel(kind) {
    if (kind === "html") return "HTML";
    if (kind === "images") return "\u56FE\u7247";
    if (kind === "markdown") return "Markdown";
    if (kind === "url") return "\u5916\u94FE";
    return "\u6587\u4EF6";
  }
  function artifactOpenHref(artifact) {
    if (artifact.sourceType === "url") return artifact.source;
    return artifact.sandboxPath ?? artifact.source;
  }
  function artifactEntryUrl(artifact, relativePath) {
    const base = artifact.sandboxPath ?? "";
    if (!relativePath) return base;
    if (!artifact.isDirectory || !base.endsWith("/")) return base;
    return `${base}${relativePath.split("/").map((segment) => encodeURIComponent(segment)).join("/")}`;
  }
  function artifactScopes(artifacts) {
    return [...new Set(artifacts.map((item) => item.scope).filter((scope) => Boolean(scope)))].sort();
  }
  function filterArtifacts(artifacts, options) {
    const query = options.query.trim().toLowerCase();
    return sortArtifacts(artifacts).filter((artifact) => {
      if (options.workspace !== "all" && artifact.home !== options.workspace && artifact.workspace !== options.workspace) return false;
      if (options.scope !== "all" && artifact.scope !== options.scope) return false;
      if (!query) return true;
      const haystack = [artifact.id, artifact.name ?? "", artifact.title, artifact.scope ?? "", artifact.kind, artifact.source].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }

  // src/board-ui/entities/terminal/types.ts
  var GROUP_LABELS = {
    working: "Working",
    needs_attention: "Needs Attention",
    idle: "Idle",
    finished: "Finished"
  };
  var TERMINAL_GROUPS = [
    { key: "working", label: "Working", zh: "\u8FD0\u884C\u4E2D" },
    { key: "needs_attention", label: "Needs Attention", zh: "\u9700\u5173\u6CE8" },
    { key: "idle", label: "Idle", zh: "\u7A7A\u95F2" },
    { key: "finished", label: "Finished", zh: "\u5DF2\u7ED3\u675F" }
  ];
  function terminalBadgeClass(group) {
    if (group === "needs_attention") return "warn";
    if (group === "finished") return "neutral";
    if (group === "idle") return "neutral";
    return "neutral";
  }

  // src/board-ui/entities/terminal/model.ts
  function terminalStateLabel(terminal) {
    if (terminal.state === "live") return GROUP_LABELS[terminal.group] ?? terminal.group;
    return terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state;
  }
  function terminalCardMeta(terminal) {
    const teamRun = terminal.labels.team ? `${terminal.labels.team}${terminal.labels.run ? `/${terminal.labels.run}` : ""}` : null;
    const parts = [terminal.agent ?? "-", baseName(terminal.workspace ?? terminal.cwd)];
    if (teamRun) parts.push(teamRun);
    if (terminal.labels.owner) parts.push(`owner:${terminal.labels.owner}`);
    if (!terminal.workspaceMatch) parts.push("\u5916\u90E8\u7EC8\u7AEF");
    if (terminal.state !== "live") parts.push(terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state);
    return parts;
  }
  function terminalTreeMeta(terminal) {
    const where = terminal.where ?? baseName(terminal.workspace ?? terminal.cwd);
    return [
      terminal.agent,
      where,
      terminal.turn !== null ? `turn ${terminal.turn}` : null,
      terminalStateLabel(terminal)
    ].filter(Boolean).join(" \xB7 ");
  }
  function filterVisibleTerminals(terminals, selectedWorkspace, scopeAll) {
    return terminals.filter((terminal) => {
      if (!scopeAll && !terminal.workspaceMatch) return false;
      if (selectedWorkspace !== "all") {
        if (terminal.workspace) return terminal.workspace === selectedWorkspace;
        return scopeAll;
      }
      return true;
    });
  }

  // src/board-ui/features/ask-form/model.ts
  function fieldDraftValue(field, draft) {
    return Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
  }
  function toggleMultiSelection(current, option, checked) {
    const list = Array.isArray(current) ? current.filter((entry) => typeof entry === "string") : [];
    return checked ? [.../* @__PURE__ */ new Set([...list, option])] : list.filter((entry) => entry !== option);
  }
  function validateAskAnswers(fields, draft) {
    const answers = {};
    const errors = {};
    for (const field of fields ?? []) {
      const rawValue = fieldDraftValue(field, draft);
      if (field.type === "boolean") {
        answers[field.name] = Boolean(rawValue);
      } else if (field.type === "multiselect") {
        const selected = Array.isArray(rawValue) ? rawValue.filter((entry) => typeof entry === "string" && Boolean(field.options?.includes(entry))) : [];
        answers[field.name] = selected;
        if (field.required && selected.length === 0) errors[field.name] = "\u8BF7\u81F3\u5C11\u52FE\u9009\u4E00\u9879";
      } else if (field.type === "select") {
        const value = typeof rawValue === "string" ? rawValue : "";
        if (field.required && !value) errors[field.name] = "\u6B64\u9879\u4E3A\u5FC5\u586B\uFF0C\u8BF7\u5148\u9009\u62E9";
        if (value !== "") answers[field.name] = value;
      } else {
        const value = typeof rawValue === "string" ? rawValue : "";
        if (field.required && !value.trim()) errors[field.name] = "\u6B64\u9879\u4E3A\u5FC5\u586B\uFF0C\u8BF7\u8865\u5145\u540E\u518D\u63D0\u4EA4";
        if (field.required || value.trim() !== "") answers[field.name] = value;
      }
    }
    return { answers, errors };
  }

  // src/board-ui/shared/api/client.ts
  async function api(path, options = {}) {
    const init = {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers: {},
      ...options.signal ? { signal: options.signal } : {}
    };
    if (options.body !== void 0) {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(options.body);
    }
    let response;
    try {
      response = await fetch(path, init);
    } catch (error) {
      throw new Error(`\u8BF7\u6C42\u5931\u8D25: ${error instanceof Error ? error.message : String(error)}`);
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const record = data;
      throw new Error(record?.error || `HTTP ${response.status}`);
    }
    return data;
  }

  // src/board-ui/shared/api/endpoints.ts
  function fetchArtifactsSnapshot() {
    return api("/api/artifacts");
  }
  function fetchArtifactEntries(home, id) {
    return api(`/api/artifacts/${encodeURIComponent(id)}/entries?home=${encodeURIComponent(home)}`);
  }
  function fetchArtifactText(home, id) {
    return api(`/api/artifacts/${encodeURIComponent(id)}/text?home=${encodeURIComponent(home)}`);
  }
  function requestRemoveArtifact(home, id) {
    return api("/api/artifacts/remove", { method: "POST", body: { home, id } });
  }
  function fetchWorkspaces() {
    return api("/api/workspaces");
  }
  function fetchItemsSnapshot() {
    return api("/api/items");
  }
  function fetchTerminalsSnapshot(scope = "all") {
    return api(`/api/terminals?scope=${encodeURIComponent(scope)}`);
  }
  function submitBoardItem(home, id, answers) {
    return api("/api/items/submit", { method: "POST", body: { home, id, answers } });
  }
  function deliverBoardItem(home, id, replyTo) {
    const body = { home, id };
    if (replyTo) body.replyTo = replyTo;
    return api("/api/items/deliver", { method: "POST", body });
  }
  function fetchBoardFile(home, id, path) {
    return api(`/api/items/file?home=${encodeURIComponent(home)}&id=${encodeURIComponent(id)}&path=${encodeURIComponent(path)}`);
  }
  function requestKillTerminal(address) {
    return api("/api/terminals/kill", { method: "POST", body: { id: address } });
  }
  function requestRmTerminal(address) {
    return api("/api/terminals/rm", { method: "POST", body: { id: address } });
  }
  function fetchTerminalTranscript(address, limit = 60, signal) {
    const query = `id=${encodeURIComponent(address)}&limit=${encodeURIComponent(String(limit))}`;
    return api(`/api/terminals/transcript?${query}`, signal ? { signal } : {});
  }

  // src/board-ui/shared/lib/lifecycle.ts
  var DEFAULT_LIFECYCLE = {
    activeSessions: 0,
    autoShutdown: false,
    idleGraceMs: 0,
    shutdownAt: null
  };
  function connectionBadgeInfo(lifecycle, now) {
    const count = lifecycle.activeSessions;
    const graceSec = Math.max(0, Math.ceil(lifecycle.idleGraceMs / 1e3));
    const shutdownAtMs = lifecycle.shutdownAt ? Date.parse(lifecycle.shutdownAt) : NaN;
    const countingDown = lifecycle.autoShutdown && count === 0 && Number.isFinite(shutdownAtMs);
    const remainingSec = countingDown ? Math.max(0, Math.ceil((shutdownAtMs - now) / 1e3)) : 0;
    let tone = "muted";
    if (count > 0) tone = "active";
    else if (countingDown) tone = "countdown";
    const title = lifecycle.autoShutdown ? count > 0 ? `${count} \u4E2A\u6D3B\u8DC3\u8FDE\u63A5\u7EF4\u6301\u770B\u677F\u8FD0\u884C\uFF08\u5F52\u96F6\u540E ${graceSec}s \u81EA\u52A8\u5173\u95ED\uFF09` : countingDown ? `0 \u4E2A\u6D3B\u8DC3\u8FDE\u63A5\uFF08\u770B\u677F\u5C06\u5728 ${remainingSec}s \u5185\u81EA\u52A8\u5173\u95ED\uFF09` : "0 \u4E2A\u6D3B\u8DC3\u8FDE\u63A5\uFF08\u81EA\u52A8\u6258\u7BA1\u6A21\u5F0F\uFF09" : `${count} \u4E2A\u6D3B\u8DC3\u8FDE\u63A5\uFF08\u5E38\u9A7B\u6A21\u5F0F\uFF0C\u4E0D\u4F1A\u81EA\u52A8\u5173\u95ED\uFF09`;
    return { tone, text: String(count), title };
  }

  // src/board-ui/app/providers/snapshot.ts
  function createSnapshotFenceState() {
    return { appliedRequestedAt: 0, lastMutationAt: 0 };
  }
  function shouldAcceptSnapshot(state, requestedAt) {
    return requestedAt >= state.appliedRequestedAt && requestedAt >= state.lastMutationAt;
  }
  function reconcileSnapshot(previous, incoming, options) {
    const { state, requestedAt } = options;
    if (!shouldAcceptSnapshot(state, requestedAt)) {
      return { value: previous, state, accepted: false };
    }
    return {
      value: incoming,
      state: { ...state, appliedRequestedAt: requestedAt },
      accepted: true
    };
  }
  function sortItemsItems(list) {
    return list.slice().sort((a7, b2) => {
      const byTime = String(b2.createdAt).localeCompare(String(a7.createdAt));
      return byTime || String(a7.id).localeCompare(String(b2.id));
    });
  }
  function reconcileItemsSnapshot(previous, incoming, options) {
    const next = reconcileSnapshot(previous, sortItemsItems(incoming), options);
    return { items: next.value, state: next.state, accepted: next.accepted };
  }
  function reconcileTerminalsSnapshot(previous, incoming, options) {
    const next = reconcileSnapshot(previous, {
      terminals: incoming.terminals ?? [],
      available: Boolean(incoming.available)
    }, options);
    return {
      terminals: next.value.terminals,
      available: next.value.available,
      state: next.state,
      accepted: next.accepted
    };
  }
  function sortArtifactsItems(list) {
    return list.slice().sort(compareArtifacts);
  }
  function reconcileArtifactsSnapshot(previous, incoming, options) {
    const next = reconcileSnapshot(previous, sortArtifactsItems(incoming), options);
    return { artifacts: next.value, state: next.state, accepted: next.accepted };
  }

  // src/board-ui/app/providers/sse.ts
  function parseSseReason(value) {
    return value === "reset" ? "reset" : "update";
  }
  function parseSseData(event) {
    try {
      return JSON.parse(event.data);
    } catch {
      return null;
    }
  }

  // src/board-ui/app/providers/useBoardStream.ts
  function useBoardStream({ onError, onReset }) {
    const [hostHome, setHostHome] = s2(null);
    const [workspaces, setWorkspaces] = s2([]);
    const [items, setItems] = s2([]);
    const [terminals, setTerminals] = s2([]);
    const [terminalsAvailable, setTerminalsAvailable] = s2(true);
    const [artifacts, setArtifacts] = s2([]);
    const [sseConnected, setSseConnected] = s2(false);
    const [lifecycle, setLifecycle] = s2(DEFAULT_LIFECYCLE);
    const itemsRef = _2([]);
    const terminalsRef = _2([]);
    const terminalsAvailableRef = _2(true);
    const artifactsRef = _2([]);
    const itemsFenceRef = _2(createSnapshotFenceState());
    const terminalsFenceRef = _2(createSnapshotFenceState());
    const artifactsFenceRef = _2(createSnapshotFenceState());
    const stampRef = _2(0);
    const onErrorRef = _2(onError);
    onErrorRef.current = onError;
    const onResetRef = _2(onReset);
    onResetRef.current = onReset;
    itemsRef.current = items;
    terminalsRef.current = terminals;
    terminalsAvailableRef.current = terminalsAvailable;
    artifactsRef.current = artifacts;
    const nextStamp = () => {
      const next = Math.max(Date.now(), stampRef.current + 1);
      stampRef.current = next;
      return next;
    };
    const applyLifecycle = (data) => {
      if (!data || typeof data !== "object") return;
      const record = data;
      const nested = record.lifecycle && typeof record.lifecycle === "object" ? record.lifecycle : record;
      setLifecycle((prev) => ({
        activeSessions: typeof nested.activeSessions === "number" ? nested.activeSessions : prev.activeSessions,
        autoShutdown: typeof nested.autoShutdown === "boolean" ? nested.autoShutdown : prev.autoShutdown,
        idleGraceMs: typeof nested.idleGraceMs === "number" ? nested.idleGraceMs : prev.idleGraceMs,
        shutdownAt: typeof nested.shutdownAt === "string" ? nested.shutdownAt : null
      }));
    };
    const applyWorkspaces = (data) => {
      if (!data) return;
      const host = data.hostHome ?? data.home;
      if (typeof host === "string") setHostHome(host);
      if (Array.isArray(data.workspaces)) setWorkspaces(data.workspaces.filter((entry) => typeof entry === "string"));
    };
    const applyItems = (data, requestedAt) => {
      if (!data) return;
      applyWorkspaces(data);
      if (Array.isArray(data.items)) {
        const result = reconcileItemsSnapshot(itemsRef.current, data.items, {
          state: itemsFenceRef.current,
          requestedAt
        });
        if (result.accepted) {
          itemsFenceRef.current = result.state;
          itemsRef.current = result.items;
          setItems(result.items);
        }
      }
      if (data.lifecycle !== void 0) applyLifecycle(data.lifecycle);
    };
    const applyArtifacts = (data, requestedAt) => {
      if (!data) return;
      applyWorkspaces(data);
      if (Array.isArray(data.artifacts)) {
        const result = reconcileArtifactsSnapshot(artifactsRef.current, data.artifacts, {
          state: artifactsFenceRef.current,
          requestedAt
        });
        if (result.accepted) {
          artifactsFenceRef.current = result.state;
          artifactsRef.current = result.artifacts;
          setArtifacts(result.artifacts);
        }
      }
    };
    const applyTerminals = (data, requestedAt) => {
      if (!data) return;
      const result = reconcileTerminalsSnapshot(
        { terminals: terminalsRef.current, available: terminalsAvailableRef.current },
        { terminals: data.terminals ?? [], available: Boolean(data.available) },
        { state: terminalsFenceRef.current, requestedAt }
      );
      if (!result.accepted) return;
      terminalsFenceRef.current = result.state;
      terminalsRef.current = result.terminals;
      terminalsAvailableRef.current = result.available;
      setTerminals(result.terminals);
      setTerminalsAvailable(result.available);
    };
    const beginLocalMutation = () => {
      const stamp = nextStamp();
      itemsFenceRef.current = { ...itemsFenceRef.current, lastMutationAt: stamp };
      terminalsFenceRef.current = { ...terminalsFenceRef.current, lastMutationAt: stamp };
      artifactsFenceRef.current = { ...artifactsFenceRef.current, lastMutationAt: stamp };
      return stamp;
    };
    const updateItemLocal = (item) => {
      const stamp = nextStamp();
      itemsFenceRef.current = { ...itemsFenceRef.current, lastMutationAt: stamp };
      const key = `${item.home}|${item.id}`;
      const index = itemsRef.current.findIndex((entry) => `${entry.home}|${entry.id}` === key);
      const next = index >= 0 ? itemsRef.current.map((entry, i3) => i3 === index ? item : entry) : [item, ...itemsRef.current];
      const sorted = sortItems(next);
      itemsRef.current = sorted;
      setItems(sorted);
    };
    const refreshTerminals = async () => {
      const requestedAt = nextStamp();
      try {
        const data = await fetchTerminalsSnapshot("all");
        applyTerminals(data, requestedAt);
      } catch {
      }
    };
    const refreshArtifacts = async () => {
      const requestedAt = nextStamp();
      try {
        const data = await fetchArtifactsSnapshot();
        applyArtifacts(data, requestedAt);
      } catch (error) {
        onErrorRef.current(error);
      }
    };
    y2(() => {
      let disposed = false;
      const loadInitial = async () => {
        const requestedAt = nextStamp();
        try {
          const [ws2, itemData, termData, artifactData] = await Promise.all([
            fetchWorkspaces(),
            fetchItemsSnapshot(),
            fetchTerminalsSnapshot("all"),
            fetchArtifactsSnapshot()
          ]);
          if (disposed) return;
          applyWorkspaces(ws2);
          applyItems(itemData, requestedAt);
          applyTerminals(termData, requestedAt);
          applyArtifacts(artifactData, requestedAt);
        } catch (error) {
          onErrorRef.current(error);
        }
      };
      void loadInitial();
      const poll = () => {
        const itemsRequestedAt = nextStamp();
        void fetchItemsSnapshot().then((data) => applyItems(data, itemsRequestedAt)).catch(() => void 0);
        void refreshTerminals();
        const artifactsRequestedAt = nextStamp();
        void fetchArtifactsSnapshot().then((data) => applyArtifacts(data, artifactsRequestedAt)).catch(() => void 0);
      };
      if (typeof EventSource === "undefined") {
        setSseConnected(false);
        const timer2 = setInterval(poll, 5e3);
        return () => {
          disposed = true;
          clearInterval(timer2);
        };
      }
      const source = new EventSource("/api/events");
      source.onopen = () => setSseConnected(true);
      source.onerror = () => setSseConnected(false);
      source.addEventListener("ready", (event) => {
        const data = parseSseData(event);
        if (!data) return;
        const requestedAt = nextStamp();
        applyWorkspaces(data);
        applyLifecycle(data);
        applyArtifacts(data, requestedAt);
      });
      source.addEventListener("lifecycle", (event) => {
        const data = parseSseData(event);
        if (data) applyLifecycle(data);
      });
      source.addEventListener("workspaces", (event) => {
        const data = parseSseData(event);
        if (data) applyWorkspaces(data);
      });
      const handleItemsEvent = (event) => {
        const data = parseSseData(event);
        if (!data) return;
        const reason = parseSseReason(data.reason);
        if (reason === "reset") onResetRef.current?.();
        applyItems(data, nextStamp());
      };
      source.addEventListener("items", handleItemsEvent);
      const handleTerminalsEvent = (event) => {
        const data = parseSseData(event);
        if (!data) return;
        applyTerminals(data, nextStamp());
      };
      source.addEventListener("terminals", handleTerminalsEvent);
      const handleArtifactsEvent = (event) => {
        const data = parseSseData(event);
        if (!data) return;
        applyArtifacts(data, nextStamp());
      };
      source.addEventListener("artifacts", handleArtifactsEvent);
      const timer = setInterval(() => {
        if (source.readyState !== 1) poll();
      }, 5e3);
      return () => {
        disposed = true;
        clearInterval(timer);
        source.close();
      };
    }, []);
    return {
      hostHome,
      workspaces,
      items,
      terminals,
      terminalsAvailable,
      artifacts,
      sseConnected,
      lifecycle,
      beginLocalMutation,
      updateItemLocal,
      refreshTerminals,
      refreshArtifacts
    };
  }

  // src/board-ui/app/providers/drafts.ts
  function useBoardDrafts() {
    const draftsRef = _2(/* @__PURE__ */ new Map());
    const errorsRef = _2(/* @__PURE__ */ new Map());
    const [, setDraftVersion] = s2(0);
    const bump = () => setDraftVersion((value) => value + 1);
    const writeDraft = (key, fieldName, value) => {
      let draft = draftsRef.current.get(key);
      if (!draft) {
        draft = {};
        draftsRef.current.set(key, draft);
      }
      draft[fieldName] = value;
      const errors = errorsRef.current.get(key);
      if (errors && errors[fieldName]) {
        delete errors[fieldName];
        if (!Object.keys(errors).length) errorsRef.current.delete(key);
      }
    };
    const setDraftText = (key, fieldName, value) => {
      const hadError = Boolean(errorsRef.current.get(key)?.[fieldName]);
      writeDraft(key, fieldName, value);
      if (hadError) bump();
    };
    const setDraftValue = (key, fieldName, value) => {
      writeDraft(key, fieldName, value);
      bump();
    };
    const setErrors = (key, errors) => {
      if (!errors || !Object.keys(errors).length) errorsRef.current.delete(key);
      else errorsRef.current.set(key, errors);
      bump();
    };
    const clearDraft = (key) => {
      draftsRef.current.delete(key);
      errorsRef.current.delete(key);
      bump();
    };
    const getDraft = (key) => draftsRef.current.get(key) ?? {};
    const getErrors = (key) => errorsRef.current.get(key) ?? {};
    return {
      draftsRef,
      errorsRef,
      getDraft,
      getErrors,
      setDraftText,
      setDraftValue,
      setErrors,
      clearDraft
    };
  }

  // src/board-ui/app/providers/useFilePreview.ts
  function useFilePreview({ onError }) {
    const [splitFile, setSplitFile] = s2(null);
    const fileCacheRef = _2(/* @__PURE__ */ new Map());
    const splitFileRef = _2(null);
    splitFileRef.current = splitFile;
    const closeFile = () => setSplitFile(null);
    const openFile = async (item, path) => {
      const key = `${itemKey(item)}|${path}`;
      if (splitFileRef.current?.key === key) {
        setSplitFile(null);
        return;
      }
      const name = baseName(path);
      const cached = fileCacheRef.current.get(key);
      if (cached !== void 0) {
        setSplitFile({ key, path, name, content: cached, loading: false });
        return;
      }
      setSplitFile({ key, path, name, content: "", loading: true });
      try {
        const data = await fetchBoardFile(item.home, item.id, path);
        const content = data.content ?? "";
        fileCacheRef.current.set(key, content);
        setSplitFile((prev) => prev && prev.key === key ? { ...prev, content, loading: false } : prev);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setSplitFile((prev) => prev && prev.key === key ? { ...prev, loading: false, error: message } : prev);
        onError(message);
      }
    };
    return { splitFile, splitFileRef, openFile, closeFile };
  }

  // src/board-ui/shared/ui/Dot.tsx
  var DOT_BASE = "inline-block h-[7px] w-[7px] shrink-0 rounded-full";
  var DOT_TONES = {
    working: "bg-working",
    attention: "bg-attention",
    warn: "bg-attention",
    needs_attention: "bg-attention",
    idle: "bg-idle",
    finished: "bg-ok",
    ok: "bg-ok",
    "ok pulse": "bg-ok animate-live-pulse",
    danger: "bg-danger",
    "working pulse": "bg-working animate-live-pulse",
    "danger pulse": "bg-danger animate-live-pulse"
  };
  function Dot({ tone, class: extra }) {
    const toneClass = DOT_TONES[tone];
    return /* @__PURE__ */ a3("span", { class: extra ? `${DOT_BASE} ${toneClass} ${extra}` : `${DOT_BASE} ${toneClass}`, "aria-hidden": "true" });
  }

  // src/board-ui/widgets/sidebar/Sidebar.tsx
  var CONN_BADGE_BASE = "ml-auto inline-flex h-[19px] min-w-[19px] shrink-0 items-center justify-center rounded-pill border px-[5px] font-mono text-[10px] leading-none font-[650] tracking-normal tabular-nums transition-[background-color,color,border-color] duration-[160ms] ease-out";
  var CONN_TONES = {
    active: "border-line-strong bg-inset text-ink",
    countdown: "border-line-strong bg-subtle text-ink-secondary",
    muted: "border-hairline bg-inset text-muted"
  };
  var NAV_BTN_BASE = "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] border-0 px-2.5 py-[7px] text-left text-[13px] transition-colors duration-[120ms] ease-out";
  var NAV_BTN_IDLE = "bg-transparent font-medium text-ink-secondary hover:bg-inset hover:text-ink";
  var NAV_BTN_ACTIVE = "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(17,22,31,0.05),0_0_0_1px_var(--color-hairline)]";
  var NAV_LEFT = "inline-flex min-w-0 items-center gap-[9px]";
  var NAV_COUNT = "font-mono text-[11.5px]";
  var NAV_COUNT_IDLE = "text-muted";
  var NAV_COUNT_DANGER = "font-semibold text-danger";
  function Sidebar({
    lifecycle,
    clockNow,
    view,
    counts,
    selectedWorkspace,
    workspaces,
    hostHome,
    attentionTerms,
    onSelectView,
    onSelectWorkspace,
    onOpenTerminal
  }) {
    const badge = connectionBadgeInfo(lifecycle, clockNow);
    const navClass = (active) => `${NAV_BTN_BASE} ${active ? NAV_BTN_ACTIVE : NAV_BTN_IDLE}`;
    return /* @__PURE__ */ a3("aside", { class: "flex min-h-0 flex-col border-r border-hairline bg-subtle max-[820px]:min-w-0 max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline", "aria-label": "\u5BFC\u822A\u4E0E\u5DE5\u4F5C\u533A", children: [
      /* @__PURE__ */ a3("div", { class: "flex h-[52px] shrink-0 items-center gap-[7px] border-b border-hairline pr-4 pl-5 max-[1180px]:gap-[5px] max-[1180px]:pr-2.5 max-[1180px]:pl-[14px]", children: [
        /* @__PURE__ */ a3("svg", { class: "block shrink-0", width: "22", height: "22", viewBox: "0 0 22 22", fill: "none", "aria-hidden": "true", children: [
          /* @__PURE__ */ a3("rect", { width: "22", height: "22", rx: "6", fill: "#1e293b" }),
          /* @__PURE__ */ a3("rect", { x: "5", y: "6", width: "3", height: "10", rx: "1", fill: "#ffffff", "fill-opacity": "0.94" }),
          /* @__PURE__ */ a3("rect", { x: "9.5", y: "6", width: "3", height: "6.5", rx: "1", fill: "#ffffff", "fill-opacity": "0.74" }),
          /* @__PURE__ */ a3("rect", { x: "14", y: "6", width: "3", height: "8.5", rx: "1", fill: "#ffffff", "fill-opacity": "0.54" })
        ] }),
        /* @__PURE__ */ a3("span", { class: "text-[14px] leading-none font-bold tracking-[-0.02em] whitespace-nowrap text-ink", children: "herdr-bots" }),
        /* @__PURE__ */ a3("span", { class: "rounded-[5px] border border-hairline bg-surface px-1.5 py-[3px] font-mono text-[10.5px] leading-none whitespace-nowrap text-muted", children: "board" }),
        /* @__PURE__ */ a3(
          "span",
          {
            class: `${CONN_BADGE_BASE} ${CONN_TONES[badge.tone]}`,
            "data-tone": badge.tone,
            role: "status",
            title: badge.title,
            "aria-label": badge.title,
            "data-active-sessions": lifecycle.activeSessions,
            children: badge.text
          }
        )
      ] }),
      /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-2.5 pt-[14px] pb-16 max-[820px]:gap-3 max-[820px]:px-3 max-[820px]:pt-2.5 max-[820px]:pb-[14px]", children: [
        /* @__PURE__ */ a3("nav", { class: "flex flex-col gap-[2px]", "aria-label": "\u89C6\u56FE\u5207\u6362", children: [
          /* @__PURE__ */ a3("button", { type: "button", class: navClass(view === "inbox"), onClick: () => onSelectView("inbox"), children: [
            /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: [
              /* @__PURE__ */ a3(Icon, { name: "inbox", size: 14 }),
              /* @__PURE__ */ a3("span", { children: "\u5F85\u5904\u7406" })
            ] }),
            counts.inbox ? /* @__PURE__ */ a3("span", { class: `${NAV_COUNT} ${NAV_COUNT_IDLE}`, children: counts.inbox }) : null
          ] }),
          /* @__PURE__ */ a3("button", { type: "button", class: navClass(view === "failed"), onClick: () => onSelectView("failed"), children: [
            /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: [
              /* @__PURE__ */ a3(Icon, { name: "alert", size: 14 }),
              /* @__PURE__ */ a3("span", { children: "\u6295\u9012\u5F02\u5E38" })
            ] }),
            counts.failed ? /* @__PURE__ */ a3("span", { class: `${NAV_COUNT} ${NAV_COUNT_DANGER}`, children: counts.failed }) : null
          ] }),
          /* @__PURE__ */ a3("button", { type: "button", class: navClass(view === "archived"), onClick: () => onSelectView("archived"), children: [
            /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: [
              /* @__PURE__ */ a3(Icon, { name: "checkCircle", size: 14 }),
              /* @__PURE__ */ a3("span", { children: "\u5DF2\u5F52\u6863" })
            ] }),
            counts.archived ? /* @__PURE__ */ a3("span", { class: `${NAV_COUNT} ${NAV_COUNT_IDLE}`, children: counts.archived }) : null
          ] }),
          /* @__PURE__ */ a3("button", { type: "button", class: navClass(view === "all"), onClick: () => onSelectView("all"), children: [
            /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: [
              /* @__PURE__ */ a3(Icon, { name: "layers", size: 14 }),
              /* @__PURE__ */ a3("span", { children: "\u5168\u90E8" })
            ] }),
            /* @__PURE__ */ a3("span", { class: `${NAV_COUNT} ${NAV_COUNT_IDLE}`, children: counts.filtered })
          ] }),
          /* @__PURE__ */ a3("button", { type: "button", class: navClass(view === "artifacts"), onClick: () => onSelectView("artifacts"), children: [
            /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: [
              /* @__PURE__ */ a3(Icon, { name: "artifact", size: 14 }),
              /* @__PURE__ */ a3("span", { children: "\u5236\u54C1" })
            ] }),
            counts.artifacts ? /* @__PURE__ */ a3("span", { class: `${NAV_COUNT} ${NAV_COUNT_IDLE}`, children: counts.artifacts }) : null
          ] })
        ] }),
        /* @__PURE__ */ a3("div", { class: "flex flex-col gap-1", children: [
          /* @__PURE__ */ a3("div", { class: "px-2.5 pb-1 text-[11.5px] font-[550] text-muted", children: "\u5DE5\u4F5C\u533A" }),
          /* @__PURE__ */ a3("div", { class: "flex flex-col gap-[2px]", children: [
            /* @__PURE__ */ a3(
              "button",
              {
                type: "button",
                class: navClass(selectedWorkspace === "all"),
                onClick: () => onSelectWorkspace("all"),
                children: /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: /* @__PURE__ */ a3("span", { children: "\u5168\u90E8" }) })
              }
            ),
            workspaces.map((workspace) => /* @__PURE__ */ a3(
              "button",
              {
                type: "button",
                class: navClass(selectedWorkspace === workspace),
                title: workspace,
                onClick: () => onSelectWorkspace(workspace),
                children: [
                  /* @__PURE__ */ a3("span", { class: NAV_LEFT, children: /* @__PURE__ */ a3("span", { children: baseName(workspace) }) }),
                  workspace === hostHome ? /* @__PURE__ */ a3("span", { class: "text-[11px] text-muted", children: "\u4E3B" }) : null
                ]
              },
              workspace
            ))
          ] })
        ] }),
        attentionTerms.length ? /* @__PURE__ */ a3("div", { class: "flex flex-col gap-1", children: [
          /* @__PURE__ */ a3("div", { class: "px-2.5 pb-1 text-[11.5px] font-[550] text-muted", children: "\u963B\u585E\u7EC8\u7AEF" }),
          /* @__PURE__ */ a3("div", { class: "flex flex-col gap-[2px]", children: attentionTerms.map((terminal) => /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: "group flex w-full cursor-pointer items-center gap-2 rounded-[7px] border-0 bg-transparent px-2.5 py-1.5 text-left transition-colors duration-[120ms] ease-out hover:bg-inset",
              title: `\u70B9\u51FB\u68C0\u89C6\u7EC8\u7AEF ${terminal.address}`,
              onClick: () => onOpenTerminal(terminal.address),
              children: [
                /* @__PURE__ */ a3(Dot, { tone: "attention" }),
                /* @__PURE__ */ a3("span", { class: "flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] text-ink-secondary group-hover:text-ink", children: terminal.name || terminal.address }),
                /* @__PURE__ */ a3("span", { class: "shrink-0 font-mono text-[11px] tabular-nums text-muted", children: terminal.address })
              ]
            },
            terminal.address
          )) })
        ] }) : null
      ] })
    ] });
  }

  // src/board-ui/shared/ui/classes.ts
  var BTN_BASE = "inline-flex items-center justify-center gap-1.5 rounded-sm border font-medium leading-[1.25] whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-[140ms] ease-out enabled:active:translate-y-[0.5px] disabled:cursor-not-allowed disabled:opacity-[0.42]";
  var BTN_SIZE = "px-3 py-[7px] text-[13px]";
  var BTN_SM = "px-2.5 py-[5px] text-[12.5px]";
  var BTN_DEFAULT = "border-control bg-surface text-ink shadow-[0_1px_1.5px_rgba(17,22,31,0.03)] enabled:hover:border-line-strong enabled:hover:bg-hover";
  var BTN_PRIMARY = "border-accent bg-accent text-accent-ink shadow-[0_1px_2px_rgba(29,78,216,0.22)] enabled:hover:border-accent-hover enabled:hover:bg-accent-hover";
  var BTN_GHOST = "border-transparent bg-transparent text-ink-secondary shadow-none enabled:hover:border-transparent enabled:hover:bg-subtle enabled:hover:text-ink";
  var BTN_DANGER_SUBTLE = "border-transparent bg-transparent text-ink-secondary shadow-none enabled:hover:border-danger-border enabled:hover:bg-danger-soft enabled:hover:text-danger";
  var CHIP_BASE = "inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] border border-hairline bg-subtle px-[7px] py-[2px] text-[11.5px] text-ink-secondary";
  var BADGE_BASE = "inline-flex items-center gap-[5px] whitespace-nowrap rounded-pill border px-2 py-[2px] text-[11.5px] font-medium leading-[1.4]";
  var BADGE_TONES = {
    neutral: "border-hairline bg-subtle text-ink-secondary",
    working: "border-transparent bg-working-soft text-working",
    attention: "border-transparent bg-attention-soft text-attention",
    warn: "border-transparent bg-attention-soft text-attention",
    ok: "border-transparent bg-ok-soft text-ok",
    danger: "border-transparent bg-danger-soft text-danger"
  };
  var EMPTY_STATE = "rounded-md border border-dashed border-line-strong px-[18px] py-7 text-center text-[13px] text-muted";
  var EMPTY_STATE_COMPACT = "rounded-md border border-dashed border-line-strong px-2.5 py-4 text-center text-[12px] text-muted";
  var FIELD_CONTROL_BASE = "w-full rounded-[8px] px-3 py-[9px] text-[13.5px] leading-[1.48] shadow-[0_1px_2px_rgba(17,22,31,0.025)] transition-[border-color,box-shadow,background-color] duration-150 ease-out placeholder:text-muted/75 focus:outline-none";
  var FIELD_CONTROL = "border border-control bg-surface text-ink hover:border-line-strong focus:border-focus focus:shadow-[0_0_0_3px_var(--color-focus-ring)]";
  var FIELD_CONTROL_ERROR = "border border-danger bg-[color-mix(in_srgb,var(--color-danger-soft)_35%,var(--color-surface))] focus:border-danger focus:shadow-[0_0_0_3px_rgba(185,28,28,0.14)]";
  var SEG_CONTROL = "inline-flex items-center gap-[2px] rounded-sm border border-hairline bg-subtle p-[2px]";
  var SEG_BTN = "cursor-pointer rounded-[4px] px-[9px] py-1 text-[12px] font-medium whitespace-nowrap transition-[background-color,color] duration-[140ms] ease-out hover:text-ink";
  var SEG_BTN_ACTIVE = "bg-surface text-ink shadow-card";
  var SEG_BTN_IDLE = "bg-transparent text-ink-secondary";
  var TOGGLE_TRACK = "absolute inset-0 rounded-pill bg-line-strong transition-[background-color] duration-[160ms] ease-out after:absolute after:top-[2px] after:left-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_2.5px_rgba(15,23,42,0.24)] after:transition-transform after:duration-[160ms] after:ease-out peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";

  // src/board-ui/shared/lib/text.ts
  function formatAnswerValue(value) {
    if (Array.isArray(value)) return value.length ? value.map(String).join(" / ") : "\uFF08\u672A\u9009\uFF09";
    if (typeof value === "boolean") return value ? "\u662F\uFF08true\uFF09" : "\u5426\uFF08false\uFF09";
    if (value === void 0 || value === null || value === "") return "\uFF08\u672A\u586B\u5199\uFF09";
    return String(value);
  }
  function relativeTime(iso) {
    if (!iso) return "";
    const time = Date.parse(iso);
    if (!Number.isFinite(time)) return "";
    const diff = Date.now() - time;
    if (diff < 6e4) return "\u521A\u521A";
    if (diff < 36e5) return `${Math.floor(diff / 6e4)} \u5206\u949F\u524D`;
    if (diff < 864e5) return `${Math.floor(diff / 36e5)} \u5C0F\u65F6\u524D`;
    if (diff < 7 * 864e5) return `${Math.floor(diff / 864e5)} \u5929\u524D`;
    return new Date(time).toISOString().slice(0, 10);
  }
  function formatDurationMs(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "";
    if (value < 1e3) return `${Math.round(value)}ms`;
    if (value < 6e4) return `${(value / 1e3).toFixed(value < 1e4 ? 1 : 0)}s`;
    const minutes = Math.floor(value / 6e4);
    const seconds = Math.round(value % 6e4 / 1e3);
    return `${minutes}m${seconds}s`;
  }
  function formatTokenCount(value) {
    if (!Number.isFinite(value)) return "0";
    const abs = Math.abs(value);
    if (abs >= 1e6) return `${(value / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
    if (abs >= 1e3) return `${(value / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}k`;
    return String(Math.round(value));
  }
  function formatCostUsd(value) {
    if (!Number.isFinite(value) || value <= 0) return "$0.00";
    if (value < 0.01) return `$${value.toFixed(4)}`;
    return `$${value.toFixed(2)}`;
  }

  // src/board-ui/entities/ask-item/ui.tsx
  var ROW_BASE = "relative isolate flex w-full cursor-pointer flex-col gap-1.5 border-0 border-b border-hairline px-4 py-[14px] text-left transition-colors duration-[120ms] ease-out";
  var ROW_IDLE = "bg-transparent hover:bg-hover";
  var ROW_ACTIVE = "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)] hover:bg-hover";
  function AskItemRow({
    item,
    active,
    anchorHighlight,
    onSelect
  }) {
    const key = itemKey(item);
    const stateNote = isFailedItem(item) ? /* @__PURE__ */ a3("span", { class: "font-[550] text-danger", children: "\u6295\u9012\u5931\u8D25" }) : isDelivering(item) ? /* @__PURE__ */ a3("span", { class: "font-[550] text-muted", children: "\u6295\u9012\u4E2D" }) : null;
    return /* @__PURE__ */ a3(
      "button",
      {
        type: "button",
        class: `${ROW_BASE} ${active ? ROW_ACTIVE : ROW_IDLE}${anchorHighlight ? " anchor-highlight" : ""}`,
        "data-item-key": key,
        onClick: onSelect,
        children: [
          /* @__PURE__ */ a3("div", { class: "flex items-start gap-[9px]", children: [
            /* @__PURE__ */ a3(Dot, { tone: itemDotClass(item), class: "mt-[6px]" }),
            /* @__PURE__ */ a3("span", { class: `line-clamp-2 text-[13.5px] leading-[1.42] text-ink ${active ? "font-semibold" : "font-[550]"}`, children: item.title })
          ] }),
          /* @__PURE__ */ a3("div", { class: "flex items-center justify-between gap-2 pl-4 text-[12px] text-muted", children: [
            /* @__PURE__ */ a3("span", { children: [
              baseName(item.home),
              " \xB7 ",
              item.bot ?? "-"
            ] }),
            /* @__PURE__ */ a3("span", { class: "inline-flex shrink-0 items-center gap-1.5", children: [
              stateNote,
              /* @__PURE__ */ a3("span", { children: relativeTime(item.createdAt) })
            ] })
          ] })
        ]
      }
    );
  }

  // src/board-ui/widgets/inbox-workspace/TriageList.tsx
  function TriageList({
    heading,
    items,
    selectedKey,
    anchorId,
    onSelect
  }) {
    return /* @__PURE__ */ a3("section", { class: "flex min-h-0 flex-col border-r border-hairline bg-canvas-soft max-[820px]:max-h-[260px] max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline", "aria-label": heading, children: [
      /* @__PURE__ */ a3("div", { class: "flex items-center justify-between border-b border-hairline px-4 py-3 text-[12px] font-[550] text-muted", children: [
        /* @__PURE__ */ a3("span", { children: heading }),
        /* @__PURE__ */ a3("span", { class: "font-mono text-[11.5px] tabular-nums", children: items.length })
      ] }),
      /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto pb-16", children: items.length ? items.map((item) => {
        const key = itemKey(item);
        return /* @__PURE__ */ a3(
          AskItemRow,
          {
            item,
            active: selectedKey === key,
            anchorHighlight: anchorId === item.id,
            onSelect: () => onSelect(key)
          },
          key
        );
      }) : /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u6682\u65E0\u6761\u76EE" }) })
    ] });
  }

  // src/board-ui/features/ask-form/AskForm.tsx
  var MULTI_OPTION_BASE = "relative inline-flex cursor-pointer items-center gap-2 rounded-[8px] border px-[11px] py-[7px] text-[13px] select-none transition-[border-color,background-color,color,box-shadow] duration-[140ms] ease-out focus-within:border-focus focus-within:shadow-[0_0_0_3px_var(--color-focus-ring)]";
  var MULTI_OPTION_IDLE = "border-control bg-surface text-ink-secondary hover:border-line-strong hover:bg-hover hover:text-ink";
  var MULTI_OPTION_CHECKED = "border-[color-mix(in_srgb,var(--color-accent)_45%,var(--color-hairline))] bg-accent-soft text-ink";
  var MULTI_CHECK_BOX = "inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[4px] border border-line-strong bg-surface text-transparent transition-[background-color,border-color,color] duration-[140ms] ease-out peer-checked:border-accent peer-checked:bg-accent peer-checked:text-accent-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";
  var BOOL_ROW_BASE = "flex cursor-pointer items-center justify-between gap-4 rounded-[8px] border px-[14px] py-[11px] transition-[border-color,background-color,box-shadow] duration-[140ms] ease-out focus-within:border-focus focus-within:shadow-[0_0_0_3px_var(--color-focus-ring)]";
  var BOOL_ROW_IDLE = "border-control bg-subtle hover:border-line-strong";
  var BOOL_ROW_ON = "border-[color-mix(in_srgb,var(--color-accent)_32%,var(--color-hairline))] bg-[color-mix(in_srgb,var(--color-accent-soft)_55%,var(--color-surface))]";
  function AskForm({
    item,
    draft,
    errors,
    onTextChange,
    onValueChange,
    onSubmit,
    onOpenTerminal
  }) {
    const fields = item.fields ?? [];
    return /* @__PURE__ */ a3(
      "form",
      {
        class: "flex flex-col gap-6",
        noValidate: true,
        onSubmit: (event) => {
          event.preventDefault();
          onSubmit();
        },
        children: [
          /* @__PURE__ */ a3("div", { class: "flex flex-col gap-5", children: fields.map((field, index) => /* @__PURE__ */ a3(
            FieldControl,
            {
              itemId: item.id,
              index,
              field,
              value: fieldDraftValue(field, draft),
              error: errors[field.name],
              onTextChange: (value) => onTextChange(field.name, value),
              onValueChange: (value) => onValueChange(field.name, value),
              onToggleMulti: (option, checked, current) => onValueChange(field.name, toggleMultiSelection(current, option, checked))
            },
            field.name
          )) }),
          /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-[18px]", children: [
            /* @__PURE__ */ a3("div", { class: "inline-flex items-center gap-[7px] text-[12.5px] text-muted", children: [
              /* @__PURE__ */ a3(Dot, { tone: "working" }),
              /* @__PURE__ */ a3("span", { children: "\u63D0\u4EA4\u540E\u56DE\u4F20\u81F3\u7EC8\u7AEF" }),
              /* @__PURE__ */ a3("code", { class: "rounded-[4px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[12px] text-ink", children: item.replyTo || "-" })
            ] }),
            /* @__PURE__ */ a3("div", { class: "flex items-center gap-2", children: [
              /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`, onClick: () => onOpenTerminal(item.replyTo), children: [
                /* @__PURE__ */ a3(Icon, { name: "terminal", size: 13 }),
                /* @__PURE__ */ a3("span", { children: "\u67E5\u770B\u7EC8\u7AEF" })
              ] }),
              /* @__PURE__ */ a3("button", { type: "submit", class: `${BTN_BASE} ${BTN_SIZE} ${BTN_PRIMARY}`, children: [
                /* @__PURE__ */ a3(Icon, { name: "send", size: 14 }),
                /* @__PURE__ */ a3("span", { children: "\u63D0\u4EA4\u56DE\u7B54\u5E76\u56DE\u4F20" })
              ] })
            ] })
          ] })
        ]
      }
    );
  }
  function FieldControl({
    itemId,
    index,
    field,
    value,
    error,
    onTextChange,
    onValueChange,
    onToggleMulti
  }) {
    const fieldId = `f-${itemId}-${index}`;
    const controlTone = error ? `${FIELD_CONTROL_BASE} ${FIELD_CONTROL_ERROR}` : `${FIELD_CONTROL_BASE} ${FIELD_CONTROL}`;
    const labelRow = field.type === "boolean" ? null : /* @__PURE__ */ a3("div", { class: "flex items-baseline justify-between gap-2", children: /* @__PURE__ */ a3("label", { class: "text-[13px] font-[550] tracking-[-0.005em] text-ink", for: fieldId, children: [
      field.label || field.name,
      field.required ? /* @__PURE__ */ a3("span", { class: "ml-1 font-semibold text-danger", "aria-label": "\u5FC5\u586B", children: "*" }) : null
    ] }) });
    let control;
    if (field.type === "select") {
      control = /* @__PURE__ */ a3("div", { class: "relative block", children: [
        /* @__PURE__ */ a3(
          "select",
          {
            id: fieldId,
            class: `${controlTone} cursor-pointer appearance-none pr-[34px]`,
            value: typeof value === "string" ? value : "",
            onChange: (event) => onValueChange(event.currentTarget.value),
            children: [
              /* @__PURE__ */ a3("option", { value: "", children: "\u8BF7\u9009\u62E9\u4E00\u9879\u2026" }),
              (field.options ?? []).map((option) => /* @__PURE__ */ a3("option", { value: option, children: option }, option))
            ]
          }
        ),
        /* @__PURE__ */ a3("span", { class: "pointer-events-none absolute top-1/2 right-[11px] inline-flex -translate-y-1/2 items-center text-muted", "aria-hidden": "true", children: /* @__PURE__ */ a3(Icon, { name: "chevronDown", size: 14 }) })
      ] });
    } else if (field.type === "multiselect") {
      const values = Array.isArray(value) ? value : [];
      const gridClass = error ? "flex flex-wrap gap-2 rounded-[8px] border border-danger-border bg-[color-mix(in_srgb,var(--color-danger-soft)_40%,transparent)] p-2" : "flex flex-wrap gap-2";
      control = /* @__PURE__ */ a3("div", { class: gridClass, role: "group", "aria-label": field.label || field.name, children: (field.options ?? []).map((option) => {
        const checked = values.includes(option);
        return /* @__PURE__ */ a3("label", { class: `${MULTI_OPTION_BASE} ${checked ? MULTI_OPTION_CHECKED : MULTI_OPTION_IDLE}`, children: [
          /* @__PURE__ */ a3(
            "input",
            {
              class: "peer absolute m-0 h-px w-px opacity-0",
              type: "checkbox",
              checked,
              value: option,
              onChange: (event) => onToggleMulti(option, event.currentTarget.checked, value)
            }
          ),
          /* @__PURE__ */ a3("span", { class: MULTI_CHECK_BOX, "aria-hidden": "true", children: /* @__PURE__ */ a3(Icon, { name: "check", size: 11 }) }),
          /* @__PURE__ */ a3("span", { children: option })
        ] }, option);
      }) });
    } else if (field.type === "boolean") {
      const checked = Boolean(value);
      control = /* @__PURE__ */ a3("label", { class: `${BOOL_ROW_BASE} ${checked ? BOOL_ROW_ON : BOOL_ROW_IDLE}`, for: fieldId, children: [
        /* @__PURE__ */ a3("span", { class: "text-[13.5px] font-medium text-ink", children: [
          field.label || field.name,
          field.required ? /* @__PURE__ */ a3("span", { class: "ml-1 font-semibold text-danger", "aria-label": "\u5FC5\u586B", children: "*" }) : null
        ] }),
        /* @__PURE__ */ a3("span", { class: "relative h-5 w-9 shrink-0", children: [
          /* @__PURE__ */ a3(
            "input",
            {
              id: fieldId,
              class: "peer absolute h-0 w-0 opacity-0",
              type: "checkbox",
              checked,
              onChange: (event) => onValueChange(event.currentTarget.checked)
            }
          ),
          /* @__PURE__ */ a3("span", { class: TOGGLE_TRACK })
        ] })
      ] });
    } else if (field.type === "textarea") {
      control = /* @__PURE__ */ a3(
        "textarea",
        {
          id: fieldId,
          class: `${controlTone} min-h-[92px] resize-y leading-[1.6]`,
          value: typeof value === "string" ? value : "",
          placeholder: "\u8F93\u5165\u8865\u5145\u8BF4\u660E\u2026",
          onInput: (event) => onTextChange(event.currentTarget.value)
        }
      );
    } else {
      control = /* @__PURE__ */ a3(
        "input",
        {
          id: fieldId,
          type: "text",
          class: controlTone,
          value: typeof value === "string" ? value : "",
          onInput: (event) => onTextChange(event.currentTarget.value)
        }
      );
    }
    return /* @__PURE__ */ a3("div", { class: "flex flex-col gap-[7px]", children: [
      labelRow,
      control,
      error ? /* @__PURE__ */ a3("div", { class: "mt-px inline-flex items-center gap-[5px] text-[12px] text-danger", children: [
        /* @__PURE__ */ a3(Icon, { name: "alert", size: 13 }),
        /* @__PURE__ */ a3("span", { children: error })
      ] }) : null
    ] });
  }

  // src/board-ui/shared/lib/clipboard.ts
  function legacyCopyText(text2) {
    if (typeof document === "undefined" || !document.body) return false;
    const textarea = document.createElement("textarea");
    textarea.value = text2;
    textarea.setAttribute("readonly", "");
    textarea.setAttribute("aria-hidden", "true");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.width = "1px";
    textarea.style.height = "1px";
    textarea.style.padding = "0";
    textarea.style.border = "0";
    textarea.style.opacity = "0";
    const previousFocus = typeof document.activeElement === "object" ? document.activeElement : null;
    document.body.appendChild(textarea);
    let copied = false;
    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text2.length);
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    document.body.removeChild(textarea);
    if (previousFocus && typeof previousFocus.focus === "function") {
      try {
        previousFocus.focus();
      } catch {
      }
    }
    return copied;
  }
  async function copyTextToClipboard(text2) {
    if (!text2) return false;
    const nav = typeof navigator !== "undefined" ? navigator : null;
    const secureContext = typeof window === "undefined" || window.isSecureContext !== false;
    if (secureContext && nav?.clipboard?.writeText) {
      try {
        await nav.clipboard.writeText(text2);
        return true;
      } catch {
      }
    }
    return legacyCopyText(text2);
  }

  // src/board-ui/features/artifact-preview/HtmlArtifactView.tsx
  function HtmlArtifactView({
    artifact,
    revision,
    compact
  }) {
    if (!artifact.exists) {
      return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u6E90\u6587\u4EF6\u6216\u76EE\u5F55\u5DF2\u4E0D\u5B58\u5728\uFF0C\u8BF7\u68C0\u67E5\u78C1\u76D8\u540E\u91CD\u65B0\u767B\u8BB0\u3002" });
    }
    if (!artifact.sandboxPath) {
      return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u8BE5\u5236\u54C1\u7F3A\u5C11\u672C\u5730\u6C99\u7BB1\u5165\u53E3\u3002" });
    }
    return /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col bg-pane", children: [
      /* @__PURE__ */ a3(
        "iframe",
        {
          class: "min-h-0 w-full flex-1 border-0 bg-white",
          src: artifact.sandboxPath,
          title: `${artifact.title} \u6C99\u7BB1\u9884\u89C8`,
          sandbox: "allow-scripts allow-forms",
          loading: "lazy"
        },
        revision
      ),
      compact ? null : /* @__PURE__ */ a3("div", { class: "shrink-0 border-t border-hairline bg-subtle px-3.5 py-1.5 text-[11.5px] text-muted", children: "\u4E0D\u900F\u660E\u6E90\u6C99\u7BB1\u9884\u89C8\uFF1Aiframe \u8FD0\u884C\u5728\u72EC\u7ACB null \u6E90\uFF0C\u53EF\u52A0\u8F7D\u540C\u76EE\u5F55\u76F8\u5BF9\u8D44\u6E90\uFF0C\u4F46\u65E0\u6CD5\u8BFB\u53D6\u770B\u677F Cookie \u6216 /api/*" })
    ] });
  }

  // src/board-ui/features/artifact-preview/ImageLightbox.tsx
  var MIN_SCALE = 0.25;
  var MAX_SCALE = 8;
  function clampScale(value) {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 100) / 100));
  }
  var DEFAULT_VIEW = { scale: 1, x: 0, y: 0 };
  function ImageLightbox({
    images,
    index,
    onIndexChange,
    onClose
  }) {
    const safeIndex = Math.min(Math.max(0, index), Math.max(0, images.length - 1));
    const current = images[safeIndex];
    const [view, setView] = s2(DEFAULT_VIEW);
    const [dragging, setDragging] = s2(false);
    const stageRef = _2(null);
    const imgRef = _2(null);
    const viewRef = _2(DEFAULT_VIEW);
    viewRef.current = view;
    const dragRef = _2(null);
    const resetView = () => setView(DEFAULT_VIEW);
    const zoomAt = (factor, clientX, clientY) => {
      setView((prev) => {
        const nextScale = clampScale(prev.scale * factor);
        if (nextScale === prev.scale) return prev;
        const stage = stageRef.current;
        if (stage && clientX !== void 0 && clientY !== void 0) {
          const rect = stage.getBoundingClientRect();
          const cx = clientX - (rect.left + rect.width / 2);
          const cy = clientY - (rect.top + rect.height / 2);
          const ratio = nextScale / prev.scale;
          return {
            scale: nextScale,
            x: cx - (cx - prev.x) * ratio,
            y: cy - (cy - prev.y) * ratio
          };
        }
        return { ...prev, scale: nextScale };
      });
    };
    y2(() => {
      resetView();
    }, [current?.src]);
    y2(() => {
      const stage = stageRef.current;
      if (!stage) return;
      const onWheel = (event) => {
        event.preventDefault();
        const step = event.ctrlKey ? Math.exp(-event.deltaY * 0.01) : event.deltaY < 0 ? 1.16 : 1 / 1.16;
        zoomAt(step, event.clientX, event.clientY);
      };
      stage.addEventListener("wheel", onWheel, { passive: false });
      return () => stage.removeEventListener("wheel", onWheel);
    }, [current?.src]);
    y2(() => {
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === "ArrowLeft" && safeIndex > 0) {
          event.preventDefault();
          onIndexChange(safeIndex - 1);
        } else if (event.key === "ArrowRight" && safeIndex < images.length - 1) {
          event.preventDefault();
          onIndexChange(safeIndex + 1);
        } else if (event.key === "+" || event.key === "=") {
          event.preventDefault();
          zoomAt(1.25);
        } else if (event.key === "-") {
          event.preventDefault();
          zoomAt(1 / 1.25);
        } else if (event.key === "0") {
          event.preventDefault();
          resetView();
        }
      };
      window.addEventListener("keydown", onKeyDown, true);
      return () => {
        document.body.style.overflow = previousOverflow;
        window.removeEventListener("keydown", onKeyDown, true);
      };
    }, [safeIndex, images.length, onClose, onIndexChange]);
    if (!current) return null;
    const zoomNative = () => {
      const img = imgRef.current;
      if (!img || !img.naturalWidth || !img.clientWidth) {
        setView({ scale: 2, x: 0, y: 0 });
        return;
      }
      const ratio = img.naturalWidth / img.clientWidth;
      setView({ scale: clampScale(ratio > 1.05 ? ratio : 2), x: 0, y: 0 });
    };
    const handlePointerDown = (event) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (target?.closest("button, a")) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const currentView = viewRef.current;
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: currentView.x,
        originY: currentView.y,
        moved: false
      };
      setDragging(true);
    };
    const handlePointerMove = (event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
      setView((prev) => ({ ...prev, x: drag.originX + dx, y: drag.originY + dy }));
    };
    const handlePointerUp = (event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
      }
      if (!drag.moved && event.target === stageRef.current) {
        onClose();
      }
    };
    const handleDoubleClick = (event) => {
      const target = event.target;
      if (target?.closest("button, a")) return;
      const currentView = viewRef.current;
      if (Math.abs(currentView.scale - 1) > 0.05 || Math.abs(currentView.x) > 4 || Math.abs(currentView.y) > 4) {
        resetView();
      } else {
        zoomAt(2.2, event.clientX, event.clientY);
      }
    };
    const hudBtn = "inline-flex h-8 items-center justify-center gap-1 rounded-sm border border-white/15 bg-white/10 px-2.5 text-[12px] font-medium text-slate-100 transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35";
    return /* @__PURE__ */ a3(
      "div",
      {
        class: "fixed inset-0 z-50 flex flex-col bg-slate-950/92 text-slate-100 backdrop-blur-[2px] select-none",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": `\u5168\u5C4F\u9884\u89C8 ${current.label}`,
        children: [
          /* @__PURE__ */ a3("div", { class: "flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950/75 px-4", children: [
            /* @__PURE__ */ a3("div", { class: "flex min-w-0 items-center gap-2.5", children: [
              /* @__PURE__ */ a3("span", { class: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[12.5px] text-slate-200", title: current.label, children: current.label }),
              images.length > 1 ? /* @__PURE__ */ a3("span", { class: "shrink-0 rounded-pill border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-300", children: [
                safeIndex + 1,
                " / ",
                images.length
              ] }) : null
            ] }),
            /* @__PURE__ */ a3("div", { class: "flex shrink-0 items-center gap-1.5", children: [
              /* @__PURE__ */ a3("button", { type: "button", class: hudBtn, "aria-label": "\u7F29\u5C0F", title: "\u7F29\u5C0F (-)", onClick: () => zoomAt(1 / 1.25), children: /* @__PURE__ */ a3(Icon, { name: "zoomOut", size: 14 }) }),
              /* @__PURE__ */ a3(
                "button",
                {
                  type: "button",
                  class: `${hudBtn} min-w-[58px] font-mono tabular-nums`,
                  "aria-label": "\u91CD\u7F6E\u7F29\u653E",
                  title: "\u91CD\u7F6E\u9002\u5E94\u7A97\u53E3 (0)",
                  onClick: resetView,
                  children: [
                    Math.round(view.scale * 100),
                    "%"
                  ]
                }
              ),
              /* @__PURE__ */ a3("button", { type: "button", class: hudBtn, "aria-label": "\u653E\u5927", title: "\u653E\u5927 (+)", onClick: () => zoomAt(1.25), children: /* @__PURE__ */ a3(Icon, { name: "zoomIn", size: 14 }) }),
              /* @__PURE__ */ a3("button", { type: "button", class: hudBtn, "aria-label": "\u539F\u59CB\u5C3A\u5BF8", title: "1:1 \u539F\u59CB\u50CF\u7D20", onClick: zoomNative, children: "1:1" }),
              /* @__PURE__ */ a3(
                "a",
                {
                  class: `${hudBtn} no-underline`,
                  href: current.src,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  "aria-label": "\u5728\u65B0\u6807\u7B7E\u9875\u6253\u5F00\u539F\u56FE",
                  title: "\u5728\u65B0\u6807\u7B7E\u9875\u6253\u5F00\u539F\u56FE",
                  children: /* @__PURE__ */ a3(Icon, { name: "arrowUpRight", size: 14 })
                }
              ),
              /* @__PURE__ */ a3("button", { type: "button", class: hudBtn, "aria-label": "\u5173\u95ED\u5168\u5C4F\u9884\u89C8", title: "\u5173\u95ED (Esc)", onClick: onClose, children: /* @__PURE__ */ a3(Icon, { name: "close", size: 14 }) })
            ] })
          ] }),
          /* @__PURE__ */ a3(
            "div",
            {
              ref: stageRef,
              class: `relative flex min-h-0 flex-1 items-center justify-center overflow-hidden ${dragging ? "cursor-grabbing" : "cursor-grab"}`,
              onPointerDown: handlePointerDown,
              onPointerMove: handlePointerMove,
              onPointerUp: handlePointerUp,
              onPointerCancel: handlePointerUp,
              onDblClick: handleDoubleClick,
              children: [
                /* @__PURE__ */ a3(
                  "img",
                  {
                    ref: imgRef,
                    src: current.src,
                    alt: current.label,
                    draggable: false,
                    class: "max-h-[86vh] max-w-[92vw] object-contain will-change-transform",
                    style: {
                      transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
                      transition: dragging ? "none" : "transform 80ms ease-out"
                    }
                  }
                ),
                images.length > 1 ? /* @__PURE__ */ a3($, { children: [
                  /* @__PURE__ */ a3(
                    "button",
                    {
                      type: "button",
                      class: "absolute left-4 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-slate-900/75 text-slate-100 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-25",
                      "aria-label": "\u4E0A\u4E00\u5F20",
                      title: "\u4E0A\u4E00\u5F20 (\u2190)",
                      disabled: safeIndex <= 0,
                      onClick: () => onIndexChange(Math.max(0, safeIndex - 1)),
                      children: /* @__PURE__ */ a3(Icon, { name: "chevronLeft", size: 18 })
                    }
                  ),
                  /* @__PURE__ */ a3(
                    "button",
                    {
                      type: "button",
                      class: "absolute right-4 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-slate-900/75 text-slate-100 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-25",
                      "aria-label": "\u4E0B\u4E00\u5F20",
                      title: "\u4E0B\u4E00\u5F20 (\u2192)",
                      disabled: safeIndex >= images.length - 1,
                      onClick: () => onIndexChange(Math.min(images.length - 1, safeIndex + 1)),
                      children: /* @__PURE__ */ a3(Icon, { name: "chevronRight", size: 18 })
                    }
                  )
                ] }) : null
              ]
            }
          ),
          /* @__PURE__ */ a3("div", { class: "flex h-9 shrink-0 items-center justify-center border-t border-white/10 bg-slate-950/75 px-4 text-[11.5px] text-slate-400", children: [
            "\u6EDA\u8F6E\u7F29\u653E \xB7 \u62D6\u62FD\u5E73\u79FB \xB7 \u53CC\u51FB\u653E\u5927/\u590D\u4F4D",
            images.length > 1 ? " \xB7 \u2190/\u2192 \u5207\u56FE" : "",
            " \xB7 Esc \u6216\u70B9\u51FB\u7A7A\u767D\u5173\u95ED"
          ] })
        ]
      }
    );
  }

  // src/board-ui/features/artifact-preview/ImageGallery.tsx
  function ImageGallery({
    artifact,
    revision,
    compact
  }) {
    const [entries, setEntries] = s2(artifact.isDirectory ? null : []);
    const [error, setError] = s2(null);
    const [selected, setSelected] = s2("");
    const [lightboxOpen, setLightboxOpen] = s2(false);
    y2(() => {
      setLightboxOpen(false);
    }, [artifact.home, artifact.id]);
    y2(() => {
      let cancelled = false;
      setError(null);
      if (!artifact.isDirectory) {
        setEntries([]);
        setSelected(artifact.sandboxPath ?? "");
        return () => {
          cancelled = true;
        };
      }
      setEntries(null);
      fetchArtifactEntries(artifact.home, artifact.id).then((data) => {
        if (cancelled) return;
        const images2 = data.entries.filter((entry) => entry.image);
        setEntries(images2);
        setSelected((previous) => images2.some((entry) => entry.path === previous) ? previous : images2[0]?.path ?? "");
      }).catch((errorValue) => {
        if (cancelled) return;
        setEntries([]);
        setError(errorValue instanceof Error ? errorValue.message : String(errorValue));
      });
      return () => {
        cancelled = true;
      };
    }, [artifact.home, artifact.id, artifact.isDirectory, artifact.sandboxPath, revision]);
    if (!artifact.exists) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u56FE\u7247\u6E90\u6587\u4EF6\u6216\u76EE\u5F55\u5DF2\u4E0D\u5B58\u5728\u3002" });
    if (artifact.isDirectory && entries === null) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u52A0\u8F7D\u56FE\u7247\u76EE\u5F55\u2026" });
    if (error) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: error });
    const images = entries ?? [];
    const currentPath = artifact.isDirectory ? images.some((entry) => entry.path === selected) ? selected : images[0]?.path ?? "" : "";
    const currentUrl = artifact.isDirectory ? currentPath ? artifactEntryUrl(artifact, currentPath) : "" : artifact.sandboxPath ?? "";
    if (!currentUrl) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u76EE\u5F55\u4E2D\u6CA1\u6709\u53EF\u9884\u89C8\u7684\u56FE\u7247\u3002" });
    const currentIndex = images.findIndex((entry) => entry.path === currentPath);
    const thumbHeight = compact ? "max-h-[118px]" : "max-h-[170px]";
    const lightboxImages = artifact.isDirectory ? images.map((entry) => ({ src: artifactEntryUrl(artifact, entry.path), label: entry.path })) : [{ src: currentUrl, label: artifact.title }];
    return /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col bg-pane", children: [
      /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col gap-2.5 p-3", children: [
        /* @__PURE__ */ a3("div", { class: "group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-sm border border-hairline bg-surface", children: [
          /* @__PURE__ */ a3(
            "img",
            {
              src: currentUrl,
              alt: currentPath || artifact.title,
              title: "\u70B9\u51FB\u5168\u5C4F\u9884\u89C8\uFF08\u652F\u6301\u7F29\u653E\u4E0E\u62D6\u62FD\uFF09",
              class: "max-h-full max-w-full cursor-zoom-in object-contain",
              onClick: () => setLightboxOpen(true)
            },
            currentUrl
          ),
          /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} absolute right-2.5 bottom-2.5 bg-surface/90 opacity-0 shadow-sm backdrop-blur-[2px] transition-opacity group-hover:opacity-100 focus-visible:opacity-100`,
              "aria-label": "\u5168\u5C4F\u653E\u5927\u9884\u89C8",
              title: "\u5168\u5C4F\u653E\u5927\u9884\u89C8",
              onClick: () => setLightboxOpen(true),
              children: [
                /* @__PURE__ */ a3(Icon, { name: "maximize", size: 13 }),
                /* @__PURE__ */ a3("span", { children: "\u653E\u5927\u9884\u89C8" })
              ]
            }
          )
        ] }),
        artifact.isDirectory ? /* @__PURE__ */ a3($, { children: [
          /* @__PURE__ */ a3("div", { class: "flex shrink-0 flex-wrap items-center justify-between gap-2", children: [
            /* @__PURE__ */ a3("div", { class: "flex items-center gap-1.5", children: [
              /* @__PURE__ */ a3(
                "button",
                {
                  type: "button",
                  class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
                  "aria-label": "\u4E0A\u4E00\u5F20",
                  disabled: currentIndex <= 0,
                  onClick: () => setSelected(images[Math.max(0, currentIndex - 1)].path),
                  children: [
                    /* @__PURE__ */ a3(Icon, { name: "chevronLeft", size: 13 }),
                    /* @__PURE__ */ a3("span", { children: "\u4E0A\u4E00\u5F20" })
                  ]
                }
              ),
              /* @__PURE__ */ a3(
                "button",
                {
                  type: "button",
                  class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
                  "aria-label": "\u4E0B\u4E00\u5F20",
                  disabled: currentIndex < 0 || currentIndex >= images.length - 1,
                  onClick: () => setSelected(images[Math.min(images.length - 1, currentIndex + 1)].path),
                  children: [
                    /* @__PURE__ */ a3("span", { children: "\u4E0B\u4E00\u5F20" }),
                    /* @__PURE__ */ a3(Icon, { name: "chevronRight", size: 13 })
                  ]
                }
              ),
              /* @__PURE__ */ a3("span", { class: "font-mono text-[11.5px] tabular-nums text-muted", children: currentIndex >= 0 ? `${currentIndex + 1}/${images.length}` : `0/${images.length}` })
            ] }),
            currentPath ? /* @__PURE__ */ a3("span", { class: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px] text-muted", title: currentPath, children: currentPath }) : null
          ] }),
          /* @__PURE__ */ a3("div", { class: `grid shrink-0 grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 overflow-y-auto ${thumbHeight}`, children: images.map((entry) => {
            const active = entry.path === currentPath;
            return /* @__PURE__ */ a3(
              "button",
              {
                type: "button",
                title: entry.path,
                "aria-label": `\u67E5\u770B\u56FE\u7247 ${entry.path}`,
                onClick: () => setSelected(entry.path),
                class: `cursor-pointer overflow-hidden rounded-sm border p-1 transition-[border-color,background-color] duration-[120ms] ease-out ${active ? "border-line-strong bg-surface shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]" : "border-hairline bg-subtle hover:border-line-strong hover:bg-surface"}`,
                children: /* @__PURE__ */ a3("img", { src: artifactEntryUrl(artifact, entry.path), alt: entry.path, loading: "lazy", class: "h-[58px] w-full object-cover" })
              },
              entry.path
            );
          }) })
        ] }) : null
      ] }),
      lightboxOpen ? /* @__PURE__ */ a3(
        ImageLightbox,
        {
          images: lightboxImages,
          index: artifact.isDirectory ? Math.max(0, currentIndex) : 0,
          onIndexChange: (next) => {
            if (artifact.isDirectory && images[next]) setSelected(images[next].path);
          },
          onClose: () => setLightboxOpen(false)
        }
      ) : null
    ] });
  }

  // node_modules/marked/lib/marked.esm.js
  function fe() {
    return { async: false, breaks: false, extensions: null, gfm: true, hooks: null, pedantic: false, renderer: null, silent: false, tokenizer: null, walkTokens: null };
  }
  var j2 = fe();
  function Ue(a7) {
    j2 = a7;
  }
  var ge = { exec: () => null };
  function le(a7) {
    let e3 = [];
    return (n2) => {
      let t3 = Math.max(0, Math.min(3, n2 - 1)), s17 = e3[t3];
      return s17 || (s17 = a7(t3), e3[t3] = s17), s17;
    };
  }
  var Ot = /(^|[^\[])\^/g;
  function g3(a7, e3 = "") {
    let n2 = typeof a7 == "string" ? a7 : a7.source, t3 = { replace: (s17, r3) => {
      let i3 = typeof r3 == "string" ? r3 : r3.source;
      return i3 = i3.replace(Ot, "$1"), n2 = n2.replace(s17, i3), t3;
    }, getRegex: () => new RegExp(n2, e3) };
    return t3;
  }
  var Ke = ((a7 = "") => {
    try {
      return !!new RegExp("(?<=1)(?<!1)" + a7);
    } catch {
      return false;
    }
  })();
  var Tt = /(?!-[ \t])(?:\|[ \t]*)?:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*(?:\|[ \t]*)?/;
  var wt = g3(/^ *([^\n ].*)\n {0,3}(delimiter)/).replace("delimiter", Tt).getRegex();
  var Qe = /\[[\t\fxX\p{Z}]\]/u;
  var Pt = { codeRemoveIndent: /^(?: {0,3}\t| {1,4})/gm, listInterruptsParagraph: /^ {0,3}(?:[*+-]|0{0,8}1[.)])[ \t]+[^ \t\n]/, indentCodeCompensation: /^( {1,3})(?:`{3}|~{3})/, beginningSpace: /^[ \t]{1,3}/, endingHash: /#$/, startingSpaceChar: /^ /, endingSpaceChar: / $/, endingSpaceTabChar: /[ \t]$/, nonSpaceChar: /[^ ]/, newLineCharGlobal: /\n/g, tabCharGlobal: /\t/g, leadingSpaceTab: /^[ \t]+/, leadingSpaceTabGlobal: /^[ \t]+/gm, multipleSpaceGlobal: /\s+/g, multipleSpaceTabGlobal: /[ \t\r\n]+/g, blankLine: /^[ \t]*$/, doubleBlankLine: /\n[ \t]*\n[ \t]*$/, textIndentedContinuation: /^(?:\n(?: {4}| {0,3}\t)[ \t]*[^ \t\n][^\n]*)+/, blockquoteStart: /^ {0,3}>/, blockquoteSetextReplace: /\n {0,3}((?:=+|-+)[ \t]*)(?=\n|$)/g, blockquoteSetextReplace2: /^ {0,3}>[ \t]?/gm, blockquoteMarkerWhitespace: /^( {0,3}>)(\t[ \t]*)/gm, blockquoteFenceOpen: /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/, blockquoteFenceClose: /^ {0,3}(`{3,}|~{3,})[ \t]*$/, blockquoteListItemStart: /^ {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)/, nestedBlockMarker: /^ {0,3}(?:(?:[*+-]|\d{1,9}[.)])(?: |$)|> ?)/, listSetextUnderline: /^ {0,3}(?:=+|-+)[ \t]*$/, setextContinuationIndent: /\n[ \t]+/g, listReplaceNesting: /^ {1,4}(?=( {4})*[^ ])/g, listIsTask: g3(/^marker[ \t]+\S/, "u").replace("marker", Qe).getRegex(), listReplaceTask: g3(/^marker[ \t]+/, "u").replace("marker", Qe).getRegex(), listTaskCheckbox: Qe, anyLine: /\n.*\n/, hrefBrackets: /^<(.*)>$/, tableHeader: g3(/^header(?:\n|$)/).replace("header", wt).getRegex(), tableDelimiter: /[:|]/, tableDelimiterRow: g3(/^(?=[- \t]*[:|])[ \t]*delimiter$/).replace("delimiter", Tt).getRegex(), tableContent: /[^ \t\r\n]/, tableRowBlankLine: /\n[ \t]*$/, tableAlignChars: /^\||\|[ \t]*$/g, tableAlignRight: /^[ \t]*-+:[ \t]*$/, tableAlignCenter: /^[ \t]*:-+:[ \t]*$/, tableAlignLeft: /^[ \t]*:-+[ \t]*$/, startATag: /^<a /i, endATag: /^<\/a>/i, startPreScriptTag: /^<(pre|code|kbd|script)(\s|>)/i, endPreScriptTag: /^<\/(pre|code|kbd|script)(\s|>)/i, startAngleBracket: /^</, endAngleBracket: />$/, pedanticHrefTitle: /^([^'"]*[^\s])\s+(['"])(.*)\2/, unicodeAlphaNumeric: /[\p{L}\p{N}\p{M}\p{Cf}]/u, numericCharacterReference: /&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));/, numericCharacterReferenceOrAmpersand: /&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, escapeTest: /[&<>"']/, escapeReplace: /[&<>"']/g, escapeTestNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/, escapeReplaceNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, caret: Ot, percentDecode: /%25/g, findPipe: /\|/g, splitPipe: / \|/, slashPipe: /\\\|/g, carriageReturn: /\r\n|\r/g, spaceLine: /^ +$/gm, notSpaceStart: /^\S*/, endingNewline: /\n$/, listItemRegex: (a7) => new RegExp(`^( {0,3}${a7})((?:[	 ][^\\n]*)?(?:\\n|$))`), nextBulletRegex: le((a7) => new RegExp(`^ {0,${a7}}(?:[*+-]|\\d{1,9}[.)])((?:[ 	][^\\n]*)?(?:\\n|$))`)), hrRegex: le((a7) => new RegExp(`^ {0,${a7}}((?:-[ 	]*){3,}|(?:_[ 	]*){3,}|(?:\\*[ 	]*){3,})(?:\\n+|$)`)), fencesBeginRegex: le((a7) => new RegExp(`^ {0,${a7}}(?:\`{3,}(?=[^\`\\n]*(?:\\n|$))|~~~)`)), headingBeginRegex: le((a7) => new RegExp(`^ {0,${a7}}#{1,6}(?:[ \\t\\n]|$)`)), pedanticHeadingBeginRegex: le((a7) => new RegExp(`^ {0,${a7}}#`)), htmlBeginRegex: le((a7) => new RegExp(`^ {0,${a7}}(?:</?(?:${Ve})(?:[ \\t]+|\\n|$|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)`, "i")), blockquoteBeginRegex: le((a7) => new RegExp(`^ {0,${a7}}>`)), nestedContainerMarkers: /^(?: {0,3}(?:(?:[*+-]|\d{1,9}[.)])[ \t]+|>[ \t]?))+/, listTextInterrupt: /^(?:[><]|#{1,6}(?:[ \t]|$)|```|~~~|(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)|(?:=+|-+)[ \t]*$|(?:[-*_][ \t]*){3,}$)|\|/ };
  var on = /^(?:[ \t]*(?:\n|$))+/;
  var an = /^((?: {4}| {0,3}\t)[^\n]+(?:\n(?:[ \t]*(?:\n|$))*)?)+/;
  var ln = /^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})([^\n]*)(?:\n|$)(?:|([\s\S]*?)(?:\n|$))(?: {0,3}(?:(?=`)\1`*|(?=~)\1~*)[ \t]*(?=\n|$)|$)/;
  var Le = /^ {0,3}((?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/;
  var un = /^ {0,3}(#{1,6})(?=[ \t\n]|$)(.*)(?:\n+|$)/;
  var ue = / {0,3}#{1,6}(?:[ \t\n]|$)/;
  var yt = / {0,3}(?:[*+-]|\d{1,9}[.)])/;
  var Ve = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
  var Je = g3(" {0,3}(?:</?(?:tag)(?:[ \\t]+|\\n|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)").replace("tag", Ve).getRegex();
  var St = /^(?!bull |blockCode|fences|blockquote|heading|html)((?:.|\n(?![ \t]*\n|listInterrupt|fences|blockquote|heading|hr|html))+?)\n {0,3}(=+|-+)[ \t]*(?:\n+|$)/;
  var Re = (a7, e3, n2 = Pt.listInterruptsParagraph) => g3(a7).replace("listInterrupt", n2).replace(/bull/g, yt).replace(/blockCode/g, /(?: {4}| {0,3}\t)/).replace(/fences/g, / {0,3}(?:`{3,}(?=[^`\n]*(?:\n|$))|~{3,})/).replace(/blockquote/g, / {0,3}>/).replace(/heading/g, e3).replace(/hr/g, / {0,3}(?:(?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/).replace(/html/g, Je).getRegex();
  var xt = Re(St, ue);
  var cn = /^(?:bull |blockCode)/;
  var pn = /^(?:[ \t]*(?:\n|$)|listInterrupt|fences|blockquote|heading|hr|html)/;
  var hn = /\n(?:[ \t]*\n|listInterrupt|fences|blockquote|heading|hr|html)/;
  var O3 = { ...Pt, lheadingStartBlocker: Re(cn, ue), lheadingLineInterrupt: Re(pn, ue), lheadingContInterrupt: Re(hn, ue) };
  var Ct = /^([^\n]+(?:\n(?!hr|heading|lheading|blockquote|fences|list|html|table|[ \t]+\n)[^\n]+)*)/;
  var dn = /^[^\n]+/;
  var Ye = /(?!\s*\])(?:\\[\s\S]|[^\[\]\\\n]|\n(?![ \t]*\n))+/;
  var fn = g3(/^ {0,3}\[(label)\]: *(?:\n[ \t]*)?([^<\s][^\s]*|<(?:\\.|[^\n<>\\])*>)(?:(?: +(?:\n[ \t]*)?| *\n[ \t]*)(title))? *(?:\n+|$)/).replace("label", Ye).replace("title", /(?:"(?:\\[^\n]|\\(?=\n)|[^"\\\n]|\n(?![ \t]*\n))*"|'(?:\\[^\n]|\\(?=\n)|[^'\\\n]|\n(?![ \t]*\n))*'|\((?:\\[^\n]|\\(?=\n)|[^()\\\n]|\n(?![ \t]*\n))*\))/).getRegex();
  var gn = g3(/^(bull)([ \t][^\n]*?)?(?:\n|$)/).replace(/bull/g, yt).getRegex();
  var et = /<!--(?:-?>|[\s\S]*?(?:-->|$))/;
  var kn = g3("^ {0,3}(?:<(script|pre|style|textarea)(?:[\\s>]|$)[\\s\\S]*?(?:</(?:script|pre|style|textarea)>[^\\n]*\\n*|$)|comment[^\\n]*(\\n+|$)|<(?=\\?)[\\s\\S]*?(?:\\?>[^\\n]*\\n*|$)|<![A-Z][\\s\\S]*?(?:>[^\\n]*\\n*|$)|<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>[^\\n]*\\n*|$)|</?(tag)(?:[ \\t]+|\\n|/?>|$)[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|<(?!(?:script|pre|style|textarea)(?![a-z0-9-]))([a-z][a-z0-9-]*)(?:attribute)*?[ \\t]*/?>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|</[a-z][a-z0-9-]*[ \\t]*>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$))", "i").replace("comment", et).replace("tag", Ve).replace("attribute", /[ \t]+[a-zA-Z:_][\w.:-]*(?:[ \t]*=[ \t]*"[^"\n]*"|[ \t]*=[ \t]*'[^'\n]*'|[ \t]*=[ \t]*[^\s"'=<>`]+)?/).getRegex();
  var Ee = (a7, e3 = ue, n2 = false) => g3(Ct).replace("hr", Le).replace("heading", e3).replace("|lheading", "").replace(n2 ? "table" : "|table", n2 ? O3.tableHeader : "").replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace("list", a7).replace("html", Je).getRegex();
  var It = Ee(O3.listInterruptsParagraph);
  var _t = Ee(O3.listInterruptsParagraph, ue, true);
  function Lt(a7) {
    return a7 === _t ? It : a7;
  }
  var tt = / {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|\n|$)/;
  var mn = Ee(tt);
  var bt = / {0,3}> ?(?:(?!blank)(paragraph)|[^\n]*)(?:\n|$)/;
  var Et = (a7) => g3(/^(first)(?:next)*/).replace("first", g3(bt).replace("blank", /[ \t]*(?:\n|$)| {4}/).getRegex()).replace("next", g3(bt).replace("blank", /[ \t]*(?:\n|$)/).getRegex()).replace(/paragraph/g, a7).getRegex();
  var xn = Et(mn);
  var nt = { blockquote: xn, code: an, def: fn, fences: ln, heading: un, hr: Le, html: kn, lheading: xt, lheadingAfterDef: g3(xt).replace("(?: {4}| {0,3}\\t)|", "").getRegex(), list: gn, newline: on, paragraph: It, table: ge, text: dn };
  var bn = g3(/^header(?:\n((?:(?! *\n|hr|heading|blockquote|code|fences|list|html).*(?:\n|$))*)\n*|$)/).replace("header", wt).replace("hr", Le).replace("heading", ue).replace("blockquote", " {0,3}>").replace("code", "(?: {4}| {0,3}	)[^\\n]").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace("list", tt).replace("html", Je).getRegex();
  var Rn = { ...nt, table: bn, paragraph: _t };
  var At = / {0,3}#{1,6}(?:\s|$)/;
  var On = Re(St, At, /bull /);
  var Tn = { ...nt, blockquote: Et(Ee(tt, At)), html: g3(`^ *(?:comment(?: *\\n|\\s*$)|<(tag)[\\s\\S]+?</\\1>(?: *\\n{2,}|\\s*$)|<tag(?:"[^"]*"|'[^']*'|\\s[^'"/>\\s]*)*?/?>(?: *\\n{2,}|\\s*$))`).replace("comment", et).replace(/tag/g, "(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b").getRegex(), def: /^ *\[([^\]]+)\]: *<?([^\s>]+)>?(?: +(["(][^\n]+[")]))? *(?:\n+|$)/, heading: /^(#{1,6})(.*)(?:\n+|$)/, fences: ge, lheading: /^(.+?)\n {0,3}(=+|-+) *(?:\n+|$)/, paragraph: g3(Ct).replace("hr", Le).replace("heading", ` *#{1,6} *[^
]`).replace("|table", "").replace("blockquote", " {0,3}>").replace("|fences", "").replace("|list", "").replace("|html", "").replace("lheading", On).getRegex() };
  var wn = /^\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/;
  var Pn = /^(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/;
  var $t = /^( {2,}|\\)\n(?!\s*$)[ \t]*/;
  var yn = /^(`+|[^`])(?:(?= {2,}\n)|[\s\S]*?(?:(?=[\\<!\[`*_]|\b_|$)|[^ ](?= {2,}\n)))/;
  var V2 = /[\p{P}\p{S}]/u;
  var ke = /[\s\p{P}\p{S}]/u;
  var me = /[^\s\p{P}\p{S}]/u;
  var Sn = g3(/^((?![*_])punctSpace)/, "u").replace(/punctSpace/g, ke).getRegex();
  var Cn = /[\p{Pi}\p{Ps}"']/u;
  var zt = /(?!~)[\p{P}\p{S}]/u;
  var In = /(?!~)[\s\p{P}\p{S}]/u;
  var _n = /(?:[^\s\p{P}\p{S}]|~)/u;
  var Ln = g3(/link|precode-code|html/, "g").replace("link", /\[(?:[^\[\]`]|(?<a>`+)[^`]+\k<a>(?!`))*?\]\((?:\\[\s\S]|[^\\\(\)]|\((?:\\[\s\S]|[^\\\(\)])*\))*\)/).replace("precode-", Ke ? "(?<!`)()" : "(^^|[^`])").replace("code", /(?<b>`+)[^`]+\k<b>(?!`)/).replace("html", /<(?! )(?:[^<>]*?>|(?=[^<>]*<))/).getRegex();
  var Mt = /^(?:\*+(?:((?!\*)punct)|([^\s*]))?)|^_+(?:((?!_)punct)|([^\s_]))?/;
  var En = g3(Mt, "u").replace(/punct/g, V2).getRegex();
  var An = g3(Mt, "u").replace(/punct/g, zt).getRegex();
  var $n = /^(?:\*+(?:((?!\*)(?!openQuote)punct)|([^\s*]))?)|^_+(?:((?!_)(?!openQuote)punct)|([^\s_]))?/;
  var zn = g3($n, "u").replace(/openQuote/g, Cn).replace(/punct/g, V2).getRegex();
  var Bt = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)punctSpace(\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|notPunctSpace(\\*+)(?=notPunctSpace)";
  var Mn = g3(Bt, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V2).getRegex();
  var Bn = g3(Bt, "gu").replace(/\(\?=\[\\s\]\|\$\)/g, "(?=~*(?:[\\s]|$))").replace(/\(\?=punctSpace\|\$\)/g, "(?=~*(?:punctSpace|$))").replace(/\(\?=notPunctSpace\)/g, `(?=~*${me.source})`).replace(/\(\?=punct\)/g, "(?=~*punct)").replace(/notPunctSpace/g, _n).replace(/punctSpace/g, In).replace(/punct/g, zt).getRegex();
  var Dn = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)[\\s](\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|(?:(?!\\*)punct|notPunctSpace)(\\*+)(?!\\*)(?=notPunctSpace)";
  var qn = g3(Dn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V2).getRegex();
  var Hn = g3("^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)punctSpace(_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)", "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V2).getRegex();
  var jn = "^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)[\\s](_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)|(?:(?!_)punct|notPunctSpace)(_+)(?!_)(?=notPunctSpace)";
  var Fn = g3(jn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V2).getRegex();
  var Nn = g3(/^~~?(?:((?!~)punct)|[^\s~])/, "u").replace(/punct/g, V2).getRegex();
  var vn = "^[^~]+(?=[^~])|(?!~)punct(~~?)(?=[\\s]|$)|notPunctSpace(~~?)(?!~)(?=punctSpace|$)|(?!~)punctSpace(~~?)(?=notPunctSpace)|[\\s](~~?)(?!~)(?=punct)|(?!~)punct(~~?)(?!~)(?=punct)|notPunctSpace(~~?)(?=notPunctSpace)";
  var Zn = g3(vn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V2).getRegex();
  var Gn = /\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/g;
  var Wn = g3(/(`+)(?:[^`]|[^`][\s\S]*?[^`])\1(?!`)|`+|\\(punct)/, "gu").replace(/punct/g, V2).getRegex();
  var Un = g3(/^<(scheme:[^ \x00-\x1f<>]*|email)>/).replace("scheme", /[a-zA-Z][a-zA-Z0-9+.-]{1,31}/).replace("email", /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/).getRegex();
  var Qn = g3(et).replace("(?:-->|$)", "-->").getRegex();
  var Kn = g3("^comment|^</[a-zA-Z][a-zA-Z0-9-]*\\s*>|^<[a-zA-Z][a-zA-Z0-9-]*(?:attribute)*?\\s*/?>|^<\\?[\\s\\S]*?\\?>|^<![a-zA-Z]+\\s[\\s\\S]*?>|^<!\\[CDATA\\[[\\s\\S]*?\\]\\]>").replace("comment", Qn).replace("attribute", /\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?/).getRegex();
  var Dt = /\[(?:\\[\s\S]|[^\[\]\\])*\]/;
  var _e = g3(/(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\])|[^\[\]\\`])*?/).replace("brackets", Dt).getRegex();
  var Ae = /\\[^ \t\n\x00-\x1f]|\\(?=[ \t\n])|[^ \t\n\x00-\x1f\\()]/;
  var Xn = g3(/\((?:char)*\)/).replace("char", Ae).getRegex();
  var Vn = g3(/\((?:char|p1)*\)/).replace("char", Ae).replace("p1", Xn).getRegex();
  var Jn = g3(/\((?:char|p2)*\)/).replace("char", Ae).replace("p2", Vn).getRegex();
  var Yn = g3(/(?!<)(?:char|p3)+/).replace("char", Ae).replace("p3", Jn).getRegex();
  var er = g3(/^!?\[(label)\]\([ \t\n]*(href)(?:(?:[ \t]+(?:\n[ \t]*)?|\n[ \t]*)(title))?[ \t\n]*\)/).replace("label", _e).replace("href", g3(/<(?:\\.|[^\n<>\\])*>|bareHref|(?=\))/).replace("bareHref", Yn).getRegex()).replace("title", /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\((?:\\[\s\S]|[^()\\])*\)/).getRegex();
  var tr = g3(/^!?\[(label)\]\[(ref)\]/).replace("label", _e).replace("ref", Ye).getRegex();
  var nr = g3(/^!?\[(ref)\](?:\[\])?/).replace("ref", Ye).getRegex();
  var Rt = /(?!\s*\])(?:\\[\s\S]|[^\[\]\\]){1,999}/;
  var rr = g3(/(?:[^\[\]\\`]*(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\]))){0,999}?[^\[\]\\`]*?/).replace("brackets", Dt).getRegex();
  var sr = g3("reflink|nolink(?!\\()", "g").replace("reflink", g3(/^!?\[(label)\]\[(ref)\]/).replace("label", rr).replace("ref", Rt).getRegex()).replace("nolink", g3(/^!?\[(ref)\](?:\[\])?/).replace("ref", Rt).getRegex()).getRegex();
  var rt = /[hH][tT][tT][pP][sS]?|[fF][tT][pP]/;
  var qt = /[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![\w-])/;
  var Ht = g3(/[A-Za-z0-9._+-]+@domain/).replace("domain", qt).getRegex();
  var ir = g3(/(?:mailto:email|xmpp:email(?:\/[A-Za-z0-9@.]+)?)/).replace(/email/g, Ht).getRegex();
  var st = { anyPunctuation: Gn, anyPunctuationOutsideCode: Wn, autolink: Un, blockSkip: Ln, br: $t, code: Pn, del: ge, delLDelim: ge, delRDelim: ge, emStrongLDelim: En, emStrongRDelimAst: Mn, emStrongRDelimUnd: Hn, escape: wn, link: er, nolink: nr, punctuation: Sn, reflink: tr, reflinkSearch: sr, tag: Kn, text: yn, url: ge };
  var or = { ...st, emStrongLDelim: zn, emStrongRDelimAst: qn, emStrongRDelimUnd: Fn, link: g3(/^!?\[(label)\]\((.*?)\)/).replace("label", _e).getRegex(), reflink: g3(/^!?\[(label)\]\s*\[([^\]]*)\]/).replace("label", _e).getRegex() };
  function jt(a7) {
    return g3(/^(?:emailHead[^a-zA-Z0-9](?=emailProtocol)|(`+|~+|[^`~])(?:(?=[`~])|(?= {2,}\n)|emailAhead[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|protocolStart(?:protocol):\/\/|wwwStart|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9](?=emailProtocol)emailTail)))/).replace("emailHead", a7 ? /[A-Za-z0-9.+-]+(?=@)|/ : "").replace("emailAhead", a7 ? /(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|/ : "").replace("emailTail", a7 ? /|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)/ : "").replace("protocolStart", Ke ? "(?<![a-zA-Z])" : "").replace("protocol", rt).replace(/emailProtocol/g, /(?:mailto|xmpp):/).replace("wwwStart", Ke ? "(?<![^\\s*_~(])www\\." : "www\\.").getRegex();
  }
  function Ft(a7) {
    return g3(a7).replace("\\b_", "\\b_| {2,}\\n").replace(/\{2,\}/g, "*").getRegex();
  }
  var Oe = { ...st, emStrongRDelimAst: Bn, emStrongLDelim: An, delLDelim: Nn, delRDelim: Zn, url: g3(/^emailProtocol|^((?:protocol):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/).replace("emailProtocol", ir).replace("protocol", rt).replace("email", g3(Ht).replace("@", "(@)").getRegex()).getRegex(), del: /^(~~?)(?=[^\s~])((?:\\[\s\S]|[^\\])*?(?:\\[\s\S]|[^\s~\\]))\1(?=[^~]|$)/, text: jt(true) };
  var Nt = { ...Oe, br: g3($t).replace("{2,}", "*").getRegex(), text: Ft(Oe.text) };
  var Xe = { bare: g3(/(^|[^A-Za-z0-9._+-])[A-Za-z0-9._+-]+(?=@domain)/, "g").replace("domain", qt).getRegex(), urlStart: g3(/^(?:(?:protocol):\/\/|www\.[a-zA-Z0-9-]|(?:mailto|xmpp):)/).replace("protocol", rt).getRegex(), text: jt(false) };
  var ar = { ...Xe, text: Ft(Xe.text) };
  function vt(a7) {
    if (a7.url === Oe.url) {
      if (a7.text === Oe.text) return Xe;
      if (a7.text === Nt.text) return ar;
    }
  }
  var Te = { normal: nt, gfm: Rn, pedantic: Tn };
  var J2 = { normal: st, gfm: Oe, breaks: Nt, pedantic: or };
  var lr = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  var Zt = (a7) => lr[a7];
  function D3(a7, e3) {
    if (e3) {
      if (O3.escapeTest.test(a7)) return a7.replace(O3.escapeReplace, Zt);
    } else if (O3.escapeTestNoEncode.test(a7)) return a7.replace(O3.escapeReplaceNoEncode, Zt);
    return a7;
  }
  function Wt(a7) {
    return O3.numericCharacterReference.test(a7) ? a7.replace(O3.numericCharacterReferenceOrAmpersand, (e3, n2, t3) => {
      if (n2 === void 0 && t3 === void 0) return "&amp;";
      let s17 = n2 === void 0 ? Number.parseInt(t3, 16) : Number.parseInt(n2, 10);
      return s17 === 0 || s17 > 1114111 || s17 >= 55296 && s17 <= 57343 ? "\uFFFD" : s17 === 38 ? "&amp;" : String.fromCodePoint(s17);
    }) : a7;
  }
  function it(a7) {
    try {
      a7 = encodeURI(a7).replace(O3.percentDecode, "%");
    } catch {
      return null;
    }
    return a7;
  }
  function $e(a7, e3) {
    let t3 = a7.replace(O3.findPipe, (s17, r3, i3) => {
      let o5 = r3;
      for (; i3[o5 - 1] === "\\"; ) o5--;
      return (r3 - o5) % 2 ? "|" : " |";
    }).split(O3.splitPipe);
    if (O3.tableContent.test(t3[0]) || t3.shift(), t3.length > 0 && !O3.tableContent.test(t3[t3.length - 1]) && t3.pop(), e3) for (t3.length > e3 && (t3.length = e3); t3.length < e3; ) t3.push("");
    for (let s17 = 0; s17 < t3.length; s17++) {
      let r3 = t3[s17], i3 = r3.search(O3.tableContent);
      if (i3 === -1) {
        t3[s17] = "";
        continue;
      }
      let o5 = r3.length;
      for (; !O3.tableContent.test(r3[o5 - 1]); ) o5--;
      t3[s17] = r3.slice(i3, o5).replace(O3.slashPipe, "|");
    }
    return t3;
  }
  function Q(a7, e3) {
    let n2 = a7.length;
    for (; n2 > 0 && a7[n2 - 1] === e3; ) n2--;
    return a7.slice(0, n2);
  }
  function ze(a7) {
    let e3 = a7.length;
    for (; e3 > 0; ) {
      let n2 = a7.charCodeAt(e3 - 1);
      if (n2 !== 32 && n2 !== 9 && n2 !== 10) break;
      e3--;
    }
    return a7.slice(0, e3);
  }
  function ot(a7) {
    let e3 = a7.split(`
`), n2 = e3.length - 1;
    for (; n2 >= 0 && O3.blankLine.test(e3[n2]); ) n2--;
    return e3.length - n2 <= 2 ? a7 : e3.slice(0, n2 + 1).join(`
`);
  }
  function xe(a7, e3 = false) {
    let n2 = e3 ? O3.multipleSpaceGlobal : O3.multipleSpaceTabGlobal, t3 = a7.trim().replace(n2, " ").toLowerCase();
    return t3.includes("\u0131") ? t3.split("\u0131").map((s17) => s17.toUpperCase().toLowerCase()).join("\u0131") : t3.toUpperCase().toLowerCase();
  }
  function at(a7, e3) {
    if (a7.indexOf(e3[0]) === -1 && a7.indexOf(e3[1]) === -1) return -1;
    let n2 = 0;
    for (let t3 = 0; t3 < a7.length; t3++) if (a7[t3] === "\\") t3++;
    else if (a7[t3] === e3[0]) n2++;
    else if (a7[t3] === e3[1] && (n2--, n2 < 0)) return t3;
    return n2 > 0 ? -2 : -1;
  }
  var ur = `?!.,:*_'"~`;
  function cr(a7) {
    return a7 >= 48 && a7 <= 57 || a7 >= 65 && a7 <= 90 || a7 >= 97 && a7 <= 122;
  }
  function Ut(a7) {
    let e3 = a7.length, n2;
    for (; e3 > 0; ) {
      let t3 = a7[e3 - 1];
      if (t3 === ")") {
        if (n2 === void 0) {
          n2 = 0;
          for (let s17 = 0; s17 < e3; s17++) a7[s17] === "(" ? n2-- : a7[s17] === ")" && n2++;
        }
        if (n2 <= 0) break;
        n2--, e3--;
      } else if (t3 === ";") {
        let s17 = e3 - 2;
        for (; s17 >= 0 && cr(a7.charCodeAt(s17)); ) s17--;
        e3 = s17 >= 0 && s17 < e3 - 2 && a7[s17] === "&" ? s17 : e3 - 1;
      } else if (ur.includes(t3)) e3--;
      else break;
    }
    return e3;
  }
  var te = /* @__PURE__ */ new WeakMap();
  function lt(a7) {
    let e3 = { "*": -1, _: -1 }, n2 = -1, t3 = a7.length;
    for (let s17 = 0; s17 < t3; s17++) {
      let r3 = a7[s17];
      if (r3 !== "*" && r3 !== "_" && r3 !== "~") continue;
      let i3 = s17 === 0 ? `
` : a7[s17 - 1], o5 = s17 + 1;
      for (; o5 < t3 && a7[o5] === r3; ) o5++;
      i3 !== " " && i3 !== "	" && i3 !== `
` && i3 !== "\r" && i3 !== "\f" && (r3 === "~" ? n2 = s17 : e3[r3] = s17), s17 = o5 - 1;
    }
    return { maskedSrc: a7, lastPossibleEmStrongCloserIndex: e3, lastPossibleDelCloserIndex: n2 };
  }
  function Gt(a7) {
    let e3 = { "*": [], _: [] }, n2 = { "*": [], _: [] }, t3 = a7.length;
    for (let r3 = 0; r3 < t3; r3++) {
      let i3 = a7[r3];
      if (i3 !== "*" && i3 !== "_") continue;
      let o5 = r3 === 0 ? `
` : a7[r3 - 1], u3 = r3 + 1;
      for (; u3 < t3 && a7[u3] === i3; ) u3++;
      o5 !== " " && o5 !== "	" && o5 !== `
` && o5 !== "\r" && o5 !== "\f" && (e3[i3].push(r3), n2[i3].push(u3 - r3)), r3 = u3 - 1;
    }
    let s17 = { "*": [], _: [] };
    for (let r3 of ["*", "_"]) {
      let i3 = n2[r3], o5 = new Array(i3.length), u3 = 0;
      for (let c3 = i3.length - 1; c3 >= 0; c3--) u3 += i3[c3], o5[c3] = u3;
      s17[r3] = o5;
    }
    return { closerRunStarts: e3, closerCharSuffix: s17 };
  }
  function Qt(a7, e3, n2) {
    let t3 = e3 === void 0 ? {} : lt(e3);
    n2 && (t3.tag = n2);
    let s17 = te.get(a7);
    s17 ? s17.push(t3) : te.set(a7, [t3]);
  }
  function Kt(a7) {
    let e3 = te.get(a7);
    e3 && (e3.pop(), e3.length === 0 && te.delete(a7));
  }
  function Me(a7, e3, n2) {
    let t3 = te.get(a7)?.at(-1);
    return t3?.maskedSrc === e3 ? t3.lastPossibleEmStrongCloserIndex[n2] : lt(e3).lastPossibleEmStrongCloserIndex[n2];
  }
  function Xt(a7, e3, n2, t3) {
    let s17 = te.get(a7)?.at(-1), r3;
    s17 && s17.maskedSrc === e3 ? (s17.closerRunIndex || (s17.closerRunIndex = Gt(e3)), r3 = s17.closerRunIndex) : r3 = Gt(e3);
    let i3 = r3.closerRunStarts[n2], o5 = 0, u3 = i3.length;
    for (; o5 < u3; ) {
      let c3 = o5 + u3 >>> 1;
      i3[c3] < t3 ? o5 = c3 + 1 : u3 = c3;
    }
    return o5 < i3.length ? r3.closerCharSuffix[n2][o5] : 0;
  }
  function Be(a7, e3) {
    let n2 = te.get(a7)?.at(-1);
    return n2?.maskedSrc === e3 ? n2.lastPossibleDelCloserIndex : lt(e3).lastPossibleDelCloserIndex;
  }
  function ut(a7, e3) {
    let n2 = te.get(a7)?.at(-1)?.tag;
    return n2 && n2.currentSrc === e3 ? n2 : void 0;
  }
  function we(a7, e3) {
    let n2 = a7.lastGt ??= a7.src.lastIndexOf(">");
    if (n2 <= e3) return false;
    let t3 = a7.src, s17 = t3.charCodeAt(e3 + 1);
    return s17 === 63 ? (a7.lastPiEnd ??= t3.lastIndexOf("?>")) >= e3 + 2 : s17 === 33 ? t3.charCodeAt(e3 + 2) === 45 && t3.charCodeAt(e3 + 3) === 45 ? (a7.lastCommentEnd ??= t3.lastIndexOf("-->")) >= e3 + 2 : t3.startsWith("<![CDATA[", e3) ? (a7.lastCdataEnd ??= t3.lastIndexOf("]]>")) >= e3 + 9 : n2 >= e3 + 3 : true;
  }
  function De(a7, e3 = 0) {
    let n2 = e3, t3 = "";
    for (let s17 of a7) if (s17 === "	") {
      let r3 = 4 - n2 % 4;
      t3 += " ".repeat(r3), n2 += r3;
    } else t3 += s17, n2++;
    return t3;
  }
  function ct(a7, e3, n2) {
    let t3 = n2.blockquoteFenceClose.exec(a7)?.[1];
    return t3 && t3[0] === e3[0] && t3.length >= e3.length;
  }
  function Vt(a7, e3) {
    let n2 = 0, t3 = 0;
    for (; a7[t3] === " " || a7[t3] === "	"; ) {
      let s17 = a7[t3] === "	" ? 4 - n2 % 4 : 1;
      if (n2 + s17 > e3) return n2 < e3 ? " ".repeat(n2 + s17 - e3) + a7.slice(t3 + 1) : a7.slice(t3);
      n2 += s17, t3++;
    }
    return a7.slice(t3);
  }
  function Jt(a7) {
    let e3 = "", n2 = 0;
    for (let t3 = 0; t3 < a7.length; t3++) {
      let s17 = a7[t3], r3 = "", i3 = 0, o5 = 0, u3 = 0, c3 = 0, l3 = 0;
      for (; l3 < s17.length && u3 < c3 + 4; l3++) if (s17[l3] === " " || s17[l3] === "	") u3 += s17[l3] === " " ? 1 : 4 - u3 % 4;
      else if (s17[l3] === ">" && (!e3 || i3 < n2)) r3 += " ".repeat(u3 - r3.length) + ">", u3++, i3++, o5 = l3 + 1, c3 = u3 + +(s17[o5] === " " || s17[o5] === "	");
      else break;
      i3 !== n2 && (e3 = "");
      let h4 = i3 ? r3 + " ".repeat(u3 - r3.length) + s17.slice(l3) : s17, p3 = h4.slice(c3);
      if (e3) {
        if (!ct(p3, e3, O3)) {
          s17[o5] === "	" && r3.length % 4 !== 3 && (r3 += " ".repeat(4 - r3.length % 4), o5++), a7[t3] = r3 + s17.slice(o5);
          continue;
        }
        e3 = "";
      } else {
        if (O3.blockquoteListItemStart.test(p3)) break;
        e3 = O3.blockquoteFenceOpen.exec(p3)?.[1] ?? "", n2 = i3;
      }
      a7[t3] = h4;
    }
  }
  var Ne = J2.normal.tag;
  var ht = J2.normal.autolink;
  function pr(a7, e3) {
    let n2 = "";
    for (let t3 = 0; t3 < a7.length; t3++) {
      if (a7[t3] === "`") {
        let s17 = e3.inline.code.exec(a7.slice(t3));
        if (s17) {
          n2 += s17[0], t3 += s17[0].length - 1;
          continue;
        }
      }
      if (a7[t3] === "\\" && (a7[t3 + 1] === "[" || a7[t3 + 1] === "]")) {
        n2 += a7[t3 + 1], t3++;
        continue;
      }
      n2 += a7[t3];
    }
    return n2;
  }
  function Yt(a7, e3, n2, t3, s17) {
    let r3 = e3.href, i3 = e3.title || null, o5 = pr(a7[1], s17), u3 = a7[0].charAt(0) === "!", c3 = t3.state.inLink, l3 = t3.state.linkEmitted, h4 = t3.state.inRawBlock;
    t3.state.inLink = true, t3.state.linkEmitted = false;
    let p3 = t3.inlineTokens(a7[1]), f4 = t3.state.linkEmitted;
    if (t3.state.linkEmitted = l3, t3.state.inLink = c3, !u3) {
      if (f4) {
        t3.state.inRawBlock = h4;
        return;
      }
      t3.state.linkEmitted = true;
    }
    return { type: u3 ? "image" : "link", raw: n2, href: r3, title: i3, text: o5, tokens: p3 };
  }
  function hr(a7, e3, n2, t3) {
    let s17 = n2.other.indentCodeCompensation.exec(a7);
    if (s17 === null) return e3;
    let r3 = s17[1].length;
    return e3.split(`
`).map((i3) => {
      let o5 = n2.other.beginningSpace.exec(i3);
      if (o5 === null) return i3;
      let [u3] = o5, c3 = u3.indexOf("	");
      if (c3 !== -1 && c3 < r3) {
        if (t3) return " ".repeat(4 - r3) + i3.slice(c3 + 1);
        if (a7[r3] === "~") return i3;
      }
      return i3.slice(Math.min(u3.length, r3));
    }).join(`
`);
  }
  function qe(a7, e3, n2) {
    return a7.includes("	") ? a7.replace(n2.leadingSpaceTab, (t3) => De(t3, e3)) : a7;
  }
  function He(a7) {
    let e3 = a7.indexOf(`
`);
    return e3 < 0 ? a7 : a7.slice(0, e3);
  }
  function en(a7, e3, n2) {
    let t3 = e3.listTextInterrupt.exec(a7);
    return !t3 || n2 && t3[0] === "|";
  }
  function tn(a7, e3, { other: n2 }) {
    if (a7 === "?") return a7;
    if (a7) return ct(e3, a7, n2) ? "" : a7;
    let t3 = 0;
    for (; t3 < 3 && e3[t3] === " "; ) t3++;
    return e3[t3] === "<" || e3[t3] === ">" || n2.blockquoteListItemStart.test(e3) ? "?" : e3[t3] !== "`" && e3[t3] !== "~" ? "" : n2.blockquoteFenceOpen.exec(e3)?.[1] ?? "";
  }
  function dr(a7, e3, n2, t3, s17) {
    let r3 = n2.split(`
`), i3 = 0, o5 = 0;
    for (let u3 of a7) {
      if (!e3.startsWith(u3.raw, i3)) return;
      let c3 = o5, l3 = u3.raw.split(`
`);
      if (i3 += u3.raw.length, o5 += l3.length - 1, u3.type !== "code" || u3.codeBlockStyle === "indented") continue;
      let h4 = l3.at(-1) ? l3 : l3.slice(0, -1), p3 = s17.blockquoteFenceOpen.exec(h4[0])?.[1], f4 = s17.blockquoteFenceClose.exec(h4.at(-1))?.[1];
      if (!p3) continue;
      let d2 = s17.indentCodeCompensation.exec(u3.raw)?.[1].length ?? 0, P3 = r3.slice(c3 + 1, c3 + h4.length - (f4?.[0] === p3[0] && f4.length >= p3.length ? 1 : 0));
      if (!P3.some((L3) => L3.includes("	"))) continue;
      let x3 = P3.map((L3) => Vt(L3, t3 + d2)).join(`
`);
      u3.text = !x3 || x3.endsWith(`
`) ? x3 + `
` : x3;
    }
  }
  function nn(a7, e3, n2) {
    let t3 = a7, s17;
    for (; !e3.test(t3) && (s17 = n2.other.nestedBlockMarker.exec(t3)); ) t3 = t3.slice(s17[0].length);
    return t3;
  }
  function rn(a7, e3, n2, t3, s17) {
    if (!e3.includes("<")) return false;
    let r3 = t3.inline.tag === Ne, i3 = t3.inline.autolink === ht, o5 = r3 || i3 ? ut(s17, a7) ?? { src: a7, currentSrc: a7 } : void 0, u3 = o5 ? o5.src.length - a7.length : 0, c3 = o5 ? o5.lastGt ??= o5.src.lastIndexOf(">") : 0;
    if (r3 && i3 && c3 <= u3 + n2) return false;
    for (let l3 = 0; l3 < e3.length; l3++) {
      if (e3[l3] === "\\") {
        l3++;
        continue;
      }
      if (e3[l3] === "`") {
        let d2 = t3.inline.code.exec(e3.slice(l3));
        if (d2) {
          l3 += d2[0].length - 1;
          continue;
        }
      }
      if (e3[l3] !== "<") continue;
      let h4 = u3 + n2 + l3;
      if (r3 && i3 && c3 <= h4) return false;
      let p3 = a7.slice(n2 + l3), f4 = (!r3 || we(o5, h4) ? t3.inline.tag.exec(p3) : null) || (!i3 || c3 > h4 ? t3.inline.autolink.exec(p3) : null);
      if (f4) {
        if (f4[0].length > e3.length - l3) return true;
        l3 += f4[0].length - 1;
      }
    }
    return false;
  }
  function pt(a7) {
    if (!a7) return false;
    let e3 = a7.length - 1;
    for (; e3 >= 0 && a7[e3].type === "space"; ) {
      if (a7[e3].raw.includes(`
`)) return false;
      e3--;
    }
    let n2 = a7[e3];
    return !n2 || n2.raw.endsWith(`
`) ? false : n2.type === "paragraph" || n2.type === "text" || n2.type === "def" ? true : n2.type === "list" ? pt(n2.items.at(-1)?.tokens) : n2.type === "blockquote" ? pt(n2.tokens) : false;
  }
  function je(a7, e3) {
    return e3?.lineColumn?.(a7.length - a7.indexOf(`
`) - 1) === -1;
  }
  function Fe(a7, e3) {
    if (!a7 || !e3.other.tableDelimiter.test(a7[2])) return;
    let n2 = $e(a7[1]), t3 = $e(a7[2]);
    if (n2.length === t3.length) return [n2, t3];
  }
  var fr = /* @__PURE__ */ new Set(["code", "heading", "hr", "html", "table"]);
  var w2 = class a4 {
    options;
    rules;
    lexer;
    constructor(e3) {
      this.options = e3 || j2;
    }
    space(e3) {
      let n2 = this.rules.block.newline.exec(e3);
      if (n2 && n2[0].length > 0) return { type: "space", raw: n2[0] };
    }
    code(e3) {
      let n2 = this.lexer?.state.lastToken?.type;
      if (!this.options.pedantic && (n2 === "def" || this.options.gfm && (n2 === "paragraph" || n2 === "text"))) return;
      let t3 = this.rules.block.code.exec(e3);
      if (t3) {
        let s17 = this.options.pedantic ? t3[0] : ot(t3[0]), r3 = s17.replace(this.rules.other.codeRemoveIndent, "");
        return { type: "code", raw: s17, codeBlockStyle: "indented", text: r3 };
      }
    }
    fences(e3) {
      let n2 = this.rules.block.fences.exec(e3);
      if (n2) {
        let t3 = n2[0], s17 = hr(t3, n2[3] || "", this.rules, this.lexer.state.top && !this.lexer.state.inBlockquote);
        n2[3] !== void 0 && (s17 === "" || s17.endsWith(`
`)) && (s17 += `
`);
        let r3 = n2[2];
        if (r3) {
          let i3 = 0, o5 = r3.length;
          for (; i3 < o5 && (r3[i3] === " " || r3[i3] === "	"); ) i3++;
          for (; o5 > i3 && (r3[o5 - 1] === " " || r3[o5 - 1] === "	"); ) o5--;
          r3 = r3.slice(i3, o5).replace(this.rules.inline.anyPunctuation, "$1");
        }
        return { type: "code", raw: t3, lang: r3, text: s17 };
      }
    }
    heading(e3) {
      let n2 = this.rules.block.heading.exec(e3);
      if (n2) {
        let t3 = n2[2].trim();
        if (this.rules.other.endingHash.test(t3)) {
          let s17 = Q(t3, "#");
          (this.options.pedantic || !s17 || this.rules.other.endingSpaceTabChar.test(s17)) && (t3 = s17.trim());
        }
        return { type: "heading", raw: Q(n2[0], `
`), depth: n2[1].length, text: t3, tokens: this.lexer.inline(t3) };
      }
    }
    hr(e3) {
      let n2 = this.rules.block.hr.exec(e3);
      if (n2) return { type: "hr", raw: Q(n2[0], `
`) };
    }
    blockquote(e3) {
      let n2 = this.rules.block.blockquote.exec(e3);
      if (n2) {
        let t3 = Q(n2[0], `
`).split(`
`), s17 = t3.length, r3 = [], i3 = [], { pedantic: o5, gfm: u3 } = this.options, c3 = u3 && !o5, { state: l3 } = this.lexer, { other: h4 } = this.rules, { top: p3, lineColumn: f4, inBlockquote: d2, lastToken: P3 } = l3, x3 = n2[0].includes("	"), L3 = f4 && x3 ? /* @__PURE__ */ new Map() : void 0, $3 = 0, k2 = 0, E2 = 0, m3, z4 = "";
        l3.inBlockquote = true, l3.lineColumn = L3 && ((b2) => L3.get($3 - 1 - b2) ?? 0);
        try {
          for (; k2 < s17; ) {
            let b2 = m3 ? s17 : k2;
            for (; b2 < s17 && !h4.blockquoteStart.test(t3[b2]) && !(b2 > k2 && c3 && h4.tableDelimiterRow.test(t3[b2])); ) b2++;
            for (; b2 < s17 && h4.blockquoteStart.test(t3[b2]); ) b2++;
            let R = t3.slice(k2, b2);
            x3 && !m3 && p3 && !d2 && Jt(R);
            let S3 = E2;
            for (let I2 = 0; I2 < R.length; I2++) {
              let y3 = R[I2];
              if (y3[0] === ">" || h4.blockquoteStart.test(y3)) {
                let T2 = y3.indexOf(">") + 1;
                y3 = y3.slice(T2);
                let F3 = y3[0] === " " || y3[0] === "	";
                if (x3) {
                  let A3 = (f4?.(e3.length - S3) ?? 0) + T2;
                  y3[0] === "	" && m3?.type !== "blockquote" && (y3 = qe(y3, A3, h4)), L3?.set($3, A3 + Number(F3));
                }
                F3 && (y3 = y3.slice(1));
              } else !m3 && I2 && h4.listSetextUnderline.test(y3) ? y3 = "    " + y3.trimStart() : m3?.type === "list" && c3 && h4.tableDelimiterRow.test(y3) && (y3 = y3.trimStart());
              S3 += t3[k2 + I2].length + 1, $3 += y3.length + 1, R[I2] = y3;
            }
            let M2 = R.join(`
`);
            if (m3) {
              let I2 = m3.raw + z4, y3 = I2 + `
` + M2;
              l3.lastToken = i3.at(-1), l3.top = p3;
              let T2 = this[m3.type](y3);
              i3.push(T2);
              let F3 = T2.raw.slice(I2.length).split(`
`).length - 1;
              if (m3.type === "blockquote") {
                y3.slice(T2.raw.length) === `
` && (F3 = R.length);
                let A3 = r3.pop();
                r3.push(A3.slice(0, Math.max(0, A3.length - z4.length - m3.text.length)) + T2.text);
              }
              for (let A3 = 0; A3 < F3; A3++) {
                let pe2 = t3[k2++];
                E2 += pe2.length + 1, m3.type === "list" && r3.push(h4.blockquoteStart.test(pe2) ? R[A3] : pe2);
              }
              if (m3 = void 0, k2 === s17 || !h4.blockquoteStart.test(t3[k2])) break;
              continue;
            }
            if (k2 = b2, E2 = S3, r3.push(M2), l3.top = true, l3.lastToken = P3, this.lexer.blockTokens(M2, i3, true), b2 === s17) break;
            let C4 = i3.length - 1;
            if (z4 = "", !o5) for (; i3[C4]?.type === "space"; ) z4 = i3[C4--].raw + z4;
            let G3 = i3[C4]?.type;
            if (fr.has(G3) || G3 === "list" && !o5 && !pt(i3[C4].items.at(-1)?.tokens)) break;
            (G3 === "blockquote" || G3 === "list") && (m3 = i3[C4], i3.length = C4);
          }
        } finally {
          l3.lineColumn = f4, l3.top = p3, l3.inBlockquote = d2, l3.lastToken = P3;
        }
        return { type: "blockquote", raw: e3.slice(0, E2 - 1), tokens: i3, text: r3.join(`
`) };
      }
    }
    list(e3) {
      let { block: n2, other: t3 } = this.rules, s17 = n2.list.exec(e3);
      if (s17) {
        let { state: r3, inlineQueue: i3 } = this.lexer, { pedantic: o5, gfm: u3 } = this.options, c3 = u3 && !o5;
        if (!o5 && r3.lastToken?.type === "text" && !t3.listInterruptsParagraph.test(e3)) return;
        let l3 = e3, h4 = s17[1].trim(), p3 = h4.length > 1, f4 = { type: "list", raw: "", ordered: p3, start: p3 ? +h4.slice(0, -1) : "", loose: false, items: [] }, d2 = t3.listItemRegex(p3 ? "\\d{1,9}\\" + h4.slice(-1) : o5 ? "[*+-]" : "\\" + h4), { lineColumn: P3, top: x3 } = r3, L3 = [], $3 = false, k2 = !this.options.pedantic && this.fences === a4.prototype.fences && !this.options.extensions?.block?.length, E2 = [];
        for (; e3 && (s17 = d2.exec(e3)) && !n2.hr.test(e3); ) {
          let b2 = "", R, S3 = P3?.(e3.length) ?? 0, M2 = e3;
          e3 = e3.slice(s17[0].length);
          let C4 = He(s17[2]), G3 = s17[1].length, I2 = o5 ? De(C4, G3) : qe(C4, S3 + G3, t3), y3 = t3.blankLine.test(I2), T2 = y3 ? He(e3) : "", F3 = y3 ? 1 : I2.search(t3.nonSpaceChar);
          F3 > 4 && (F3 = 1);
          let A3 = o5 ? 2 : G3 + F3;
          if (o5 ? b2 = I2.replace(t3.leadingSpaceTab, "") : y3 || (I2 = I2.slice(F3), b2 = I2), y3 && t3.blankLine.test(T2)) do
            e3 = e3.slice(T2.length + 1), T2 = He(e3);
          while (e3 && t3.blankLine.test(T2));
          else if (e3) {
            let he2 = t3.nextBulletRegex(A3), de2 = t3.hrRegex(A3), gt2 = t3.fencesBeginRegex(A3), kt3 = (o5 ? t3.pedanticHeadingBeginRegex : t3.headingBeginRegex)(A3), mt2 = t3.htmlBeginRegex(A3), sn2 = t3.blockquoteBeginRegex(A3), re2 = false, B4 = o5 ? -2 : -1, be2 = 0, ye2 = 0, Se2 = "";
            for (; e3; ) {
              let ve2 = He(e3);
              if (T2 = o5 ? ve2.replace(t3.listReplaceNesting, "  ") : ve2, he2.test(T2) || sn2.test(T2) || gt2.test(T2) || kt3.test(T2) || mt2.test(T2) || de2.test(T2)) break;
              let se2 = o5 ? T2 : qe(T2, 0, t3);
              if (se2.search(t3.nonSpaceChar) >= A3 || t3.blankLine.test(T2)) b2 += `
` + se2.slice(A3), re2 = false;
              else {
                if (y3) break;
                let ee2 = c3 && t3.tableDelimiterRow.test(T2);
                if (!o5 && !re2) {
                  let N2 = false, W = "";
                  for (let v4 of b2.slice(ye2).split(`
`)) {
                    if (Se2 = tn(Se2, v4, this.rules), B4 === -2) continue;
                    let oe = v4.search(t3.nonSpaceChar);
                    if (ye2 += v4.length + 1, W && (oe < 0 || oe >= B4)) {
                      W = tn(W, v4.slice(B4), this.rules);
                      continue;
                    }
                    if (W = "", ee2 && oe < 0 && B4 > 0 && !be2) {
                      N2 = true;
                      continue;
                    }
                    if (N2 && oe >= B4 + 4) continue;
                    if (N2 = false, B4 >= 0 && oe >= 0) {
                      let U2 = v4.slice(oe);
                      if (oe >= B4 + 4 || en(U2, t3, ee2) || ee2 && t3.blockquoteListItemStart.test(U2) && !t3.listInterruptsParagraph.test(U2)) continue;
                    }
                    B4 = -1;
                    let X2 = ee2 ? De(v4, S3 + A3) : v4, ae2 = X2.includes("	") ? X2 : nn(X2, de2, this.rules), Ce2 = ae2.search(t3.nonSpaceChar);
                    if (Ce2 < 0) continue;
                    let Ie2 = ae2.slice(Ce2);
                    if (Ce2 < 4 && en(Ie2, t3, ee2)) {
                      B4 = X2.length - Ie2.length;
                      let U2 = X2.indexOf(">");
                      ee2 && U2 >= 0 && U2 < B4 && (B4 = U2), be2 = ae2 === X2 ? B4 + 4 : 0;
                    } else if (ee2 && ae2 !== X2 && !t3.blockquoteStart.test(X2)) {
                      if (Ie2[0] === "<") {
                        let U2 = ae2 + b2.slice(ye2 - 1);
                        n2.html.exec(U2)?.[0] === U2 && (W = "?");
                      } else W = t3.blockquoteFenceOpen.exec(ae2)?.[1] ?? "";
                      B4 = X2.length - ae2.length, be2 = 0, N2 = true;
                    } else Ce2 < 4 && "`~<".includes(Ie2[0]) && (B4 = -2);
                  }
                  if (W || Se2 && Se2 !== "?") break;
                  N2 && (B4 = -1);
                }
                let ie2 = I2;
                if (!o5 && !b2.includes(`
`) && !I2.includes("	") && (ie2 = nn(I2, de2, this.rules), t3.blankLine.test(ie2))) break;
                let Ze2 = !re2 && ie2.replace(t3.tabCharGlobal, "    ").search(t3.nonSpaceChar) >= 4;
                if (!re2) {
                  if (Ze2 && B4 < 0 || gt2.test(ie2) || kt3.test(ie2) || mt2.test(ie2) || de2.test(ie2)) break;
                  if (!o5) {
                    let N2 = I2.replace(t3.nestedContainerMarkers, "");
                    if (n2.fences.test(N2) || n2.heading.test(N2) || n2.hr.test(N2)) break;
                  }
                }
                let Ge = !o5 && t3.listSetextUnderline.test(T2) && (Ze2 || re2 || !T2.includes("	") && n2.lheading.test(`${I2}
${T2}`)) ? " ".repeat(Ze2 ? be2 : B4 >= 0 && !be2 ? 0 : 4) + T2.trimStart() : T2;
                ee2 && ((R ??= /* @__PURE__ */ new Set()).add(b2.length + 1), Ge = T2.trimStart());
                let We2 = !o5 && !re2 && se2.startsWith("    ") ? n2.list.exec(I2) : null;
                if (We2?.[2]) {
                  let N2 = We2[1].length, W = qe(We2[2], N2, t3), v4 = W.search(t3.nonSpaceChar);
                  v4 > 0 && v4 <= 4 && !t3.nestedBlockMarker.test(W.slice(v4)) && se2.search(t3.nonSpaceChar) >= N2 + v4 && t3.listInterruptsParagraph.test(se2.slice(N2 + v4)) && (Ge = `    ${se2}`);
                }
                b2 += `
` + Ge, ye2 = b2.length + 1, re2 = true;
              }
              y3 = t3.blankLine.test(T2), e3 = e3.slice(ve2.length + 1), I2 = se2.slice(A3);
            }
          }
          let pe2 = M2.slice(0, M2.length - e3.length);
          if (f4.loose || (f4.loose = $3, $3 = t3.doubleBlankLine.test(pe2)), R || c3 && b2.includes("	") && b2.split(`
`).some((he2) => t3.tableDelimiterRow.test(he2.trimStart().replace(t3.nestedContainerMarkers, "")))) {
            let he2 = f4.items.length;
            L3[he2] = (de2) => R?.has(f4.items[he2].text.length - de2) ? -1 : S3 + A3;
          }
          f4.items.push({ type: "list_item", raw: pe2, task: !!u3 && t3.listIsTask.test(b2), loose: false, text: b2, tokens: [] }), k2 && E2.push(A3);
        }
        let m3 = f4.items.at(-1);
        if (m3) m3.raw = ze(m3.raw), m3.text = ze(m3.text);
        else return;
        f4.raw = ze(l3.slice(0, l3.length - e3.length));
        let z4 = [];
        for (let b2 = 0; b2 < f4.items.length; b2++) {
          let R = f4.items[b2];
          r3.top = false, z4.push(i3.length), r3.lineColumn = L3[b2];
          try {
            R.tokens = this.lexer.blockTokens(R.text, []);
          } finally {
            r3.lineColumn = P3, r3.top = x3;
          }
          if (k2 && R.raw.includes("	") && R.tokens.some((S3) => S3.type === "code") && dr(R.tokens, R.text, R.raw, E2[b2], t3), !f4.loose) {
            for (let S3 of R.tokens) if (S3.type === "space" && t3.anyLine.test(S3.raw)) {
              f4.loose = true;
              break;
            }
          }
        }
        for (let b2 = 0; b2 < f4.items.length; b2++) {
          let R = f4.items[b2], S3 = R.tokens[0];
          if (R.task && (S3?.type === "text" || S3?.type === "paragraph")) {
            R.text = R.text.replace(t3.listReplaceTask, ""), S3.raw = S3.raw.replace(t3.listReplaceTask, ""), S3.text = S3.text.replace(t3.listReplaceTask, "");
            for (let C4 = z4[b2]; C4 < i3.length; C4++) if (i3[C4].tokens === S3.tokens) {
              i3[C4].src = i3[C4].src.replace(t3.listReplaceTask, "");
              break;
            }
            let M2 = t3.listTaskCheckbox.exec(R.raw);
            if (M2) {
              let C4 = { type: "checkbox", raw: M2[0] + " ", checked: M2[0][1] === "x" || M2[0][1] === "X" };
              R.checked = C4.checked, f4.loose ? S3.tokens ? (S3.raw = C4.raw + S3.raw, S3.text = C4.raw + S3.text, S3.tokens.unshift(C4)) : R.tokens.unshift({ type: "paragraph", raw: C4.raw, text: C4.raw, tokens: [C4] }) : R.tokens.unshift(C4);
            }
          } else R.task && (R.task = false);
          if (f4.loose) {
            R.loose = true;
            for (let M2 of R.tokens) M2.type === "text" && (M2.type = "paragraph");
          }
        }
        return f4;
      }
    }
    html(e3) {
      let n2 = this.rules.block.html.exec(e3);
      if (n2) {
        let t3 = this.lexer.state.lastToken?.type;
        if (!this.options.pedantic && (t3 === "paragraph" || t3 === "text") && !this.rules.other.htmlBeginRegex(4).test(e3)) return;
        let s17 = ot(n2[0]);
        return { type: "html", block: true, raw: s17, pre: n2[1] === "pre" || n2[1] === "script" || n2[1] === "style", text: s17 };
      }
    }
    def(e3) {
      let n2 = this.rules.block.def.exec(e3);
      if (n2) {
        if (!this.rules.other.startAngleBracket.test(n2[2]) && at(n2[2], "()") !== -1) return;
        let t3 = xe(n2[1], this.options.pedantic), s17 = n2[2] ? n2[2].replace(this.rules.other.hrefBrackets, "$1").replace(this.rules.inline.anyPunctuation, "$1") : "", r3 = n2[3] ? n2[3].substring(1, n2[3].length - 1).replace(this.rules.inline.anyPunctuation, "$1") : n2[3];
        return { type: "def", tag: t3, raw: Q(n2[0], `
`), href: s17, title: r3 };
      }
    }
    table(e3) {
      let { block: n2, other: t3 } = this.rules, s17;
      if (this.options.gfm && !this.options.pedantic) {
        let h4 = e3.includes(`
`) && t3.tableHeader.exec(e3);
        if (!h4) return;
        if (s17 = Fe(h4, this.rules), !s17 || je(e3, this.lexer?.state)) {
          this.lexer && (this.lexer.state.rejectedTable = h4[0]);
          return;
        }
      }
      let r3 = n2.table.exec(e3);
      if (!r3 || (s17 ??= Fe(r3, this.rules), !s17)) return;
      let [i3, o5] = s17, u3 = r3[3] && t3.tableContent.test(r3[3]) ? r3[3].replace(t3.tableRowBlankLine, "").split(`
`) : [], c3 = o5.map((h4) => t3.tableAlignRight.test(h4) ? "right" : t3.tableAlignCenter.test(h4) ? "center" : t3.tableAlignLeft.test(h4) ? "left" : null), l3 = (h4, p3) => h4.map((f4, d2) => ({ text: f4, tokens: this.lexer.inline(f4), header: p3, align: c3[d2] }));
      return { type: "table", raw: Q(r3[0], `
`), header: l3(i3, true), align: c3, rows: u3.map((h4) => l3($e(h4, i3.length), false)) };
    }
    lheading(e3) {
      let { block: n2, other: t3 } = this.rules, r3 = (!this.options.pedantic && this.lexer?.state.lastToken?.type === "def" ? n2.lheadingAfterDef : n2.lheading).exec(e3);
      if (r3) {
        if (this.options.gfm && !this.options.pedantic && t3.tableDelimiter.test(r3[1])) for (let o5 = 0, u3; (u3 = r3[1].indexOf(`
`, o5)) >= 0; o5 = u3 + 1) {
          let c3 = t3.tableHeader.exec(r3[1].slice(o5));
          if (c3 && !je(e3.slice(o5), this.lexer?.state)) {
            if (Fe(c3, this.rules)) {
              this.lexer && (this.lexer.state.lheadingTableStop = e3.length - o5);
              return;
            }
            break;
          }
        }
        let i3 = r3[1].trim();
        return !this.options.pedantic && i3.includes(`
`) && (i3 = i3.replace(t3.setextContinuationIndent, `
`)), { type: "heading", raw: Q(r3[0], `
`), depth: r3[2].charAt(0) === "=" ? 1 : 2, text: i3, tokens: this.lexer.inline(i3) };
      }
    }
    paragraph(e3) {
      let { block: n2, other: t3 } = this.rules, s17 = this.lexer.state.rejectedTable, i3 = (s17 && e3.startsWith(s17) ? Lt(n2.paragraph) : n2.paragraph).exec(e3);
      if (i3) {
        let o5 = i3[1].endsWith(`
`) ? i3[1].slice(0, -1) : i3[1], u3 = o5.indexOf(`
`) === -1 && o5.charCodeAt(0) > 32 ? o5 : o5.replace(t3.leadingSpaceTabGlobal, "");
        return { type: "paragraph", raw: i3[0], text: u3, tokens: this.lexer.inline(u3) };
      }
    }
    text(e3) {
      let { block: n2, other: t3 } = this.rules, s17 = n2.text.exec(e3);
      if (s17) {
        let r3 = this.lexer?.state, i3 = this.options.gfm && !this.options.pedantic, o5 = t3.textIndentedContinuation.exec(e3.slice(s17[0].length))?.[0] ?? "", u3 = s17[0] + o5;
        if (o5 && i3) {
          let l3 = u3.lastIndexOf(`
`), h4 = e3.slice(l3 + 1);
          Fe(t3.tableHeader.exec(h4), this.rules) && !je(h4, r3) && (u3 = u3.slice(0, l3));
        }
        let c3 = u3;
        return i3 && (o5 || je(e3, r3) || r3?.inBlockquote && r3.lastToken?.type === "text") ? c3 = u3.replace(t3.leadingSpaceTabGlobal, "") : o5 && (c3 = s17[0] + o5.replace(t3.codeRemoveIndent, "")), { type: "text", raw: u3, text: c3, tokens: this.lexer.inline(c3) };
      }
    }
    escape(e3) {
      if (e3.charCodeAt(0) !== 92) return;
      let n2 = this.rules.inline.escape.exec(e3);
      if (n2) return { type: "escape", raw: n2[0], text: n2[1] };
    }
    tag(e3) {
      if (e3.charCodeAt(0) !== 60) return;
      if (this.rules.inline.tag === Ne) {
        let t3 = ut(this, e3);
        if (t3 && !we(t3, t3.src.length - e3.length)) return;
      }
      let n2 = this.rules.inline.tag.exec(e3);
      if (n2) return !this.lexer.state.inLink && this.rules.other.startATag.test(n2[0]) ? this.lexer.state.inLink = true : this.lexer.state.inLink && this.rules.other.endATag.test(n2[0]) && (this.lexer.state.inLink = false), !this.lexer.state.inRawBlock && this.rules.other.startPreScriptTag.test(n2[0]) ? this.lexer.state.inRawBlock = true : this.lexer.state.inRawBlock && this.rules.other.endPreScriptTag.test(n2[0]) && (this.lexer.state.inRawBlock = false), { type: "html", raw: n2[0], inLink: this.lexer.state.inLink, inRawBlock: this.lexer.state.inRawBlock, block: false, text: n2[0] };
    }
    link(e3) {
      if (this.lexer.state.linkParenPossible === false) return;
      let n2 = e3.charCodeAt(0);
      if (n2 !== 91 && n2 !== 33) return;
      let t3 = this.rules.inline.link.exec(e3);
      if (t3) {
        let s17 = t3[0].charAt(0) === "!" ? 2 : 1;
        if (!this.options.pedantic && rn(e3, t3[1], s17, this.rules, this)) return;
        let r3 = t3[2].trim();
        if (!this.options.pedantic && this.rules.other.startAngleBracket.test(r3)) {
          if (!this.rules.other.endAngleBracket.test(r3)) return;
          let c3 = Q(r3.slice(0, -1), "\\");
          if ((r3.length - c3.length) % 2 === 0) return;
        } else {
          let c3 = at(t3[2], "()");
          if (c3 === -2) return;
          if (c3 > -1) {
            let h4 = (t3[0].charAt(0) === "!" ? 5 : 4) + t3[1].length + c3;
            t3[2] = t3[2].substring(0, c3), t3[0] = t3[0].substring(0, h4).trim(), t3[3] = "";
          }
        }
        let i3 = Q(t3[0].slice(0, -1), "\\");
        if ((t3[0].length - i3.length) % 2 === 0) return;
        let o5 = t3[2], u3 = "";
        if (this.options.pedantic) {
          let c3 = this.rules.other.pedanticHrefTitle.exec(o5);
          c3 && (o5 = c3[1], u3 = c3[3]);
        } else u3 = t3[3] ? t3[3].slice(1, -1) : "";
        return this.options.pedantic && (o5 = o5.trim()), this.rules.other.startAngleBracket.test(o5) && (this.options.pedantic && !this.rules.other.endAngleBracket.test(r3) ? o5 = o5.slice(1) : o5 = o5.slice(1, -1)), Yt(t3, { href: o5 && o5.replace(this.rules.inline.anyPunctuation, "$1"), title: u3 && u3.replace(this.rules.inline.anyPunctuation, "$1") }, t3[0], this.lexer, this.rules);
      }
    }
    reflink(e3, n2) {
      let t3 = e3.charCodeAt(0);
      if (t3 !== 91 && t3 !== 33) return;
      let s17;
      if ((s17 = this.rules.inline.reflink.exec(e3)) || (s17 = this.rules.inline.nolink.exec(e3))) {
        let r3 = s17[0].charAt(0) === "!" ? 2 : 1;
        if (!this.options.pedantic && rn(e3, s17[1], r3, this.rules, this)) return;
        let i3 = n2[xe(s17[2] || s17[1], this.options.pedantic)];
        if (!i3) {
          let o5 = s17[0].charAt(0);
          return { type: "text", raw: o5, text: o5 };
        }
        return Yt(s17, i3, s17[0], this.lexer, this.rules);
      }
    }
    emStrong(e3, n2, t3 = "") {
      let s17 = e3[0];
      if (s17 !== "*" && s17 !== "_") return;
      let r3 = n2.length - e3.length, i3 = Me(this, n2, s17);
      if (i3 <= r3) return;
      let o5 = this.rules.inline.emStrongLDelim.exec(e3);
      if (!o5 || !o5[1] && !o5[2] && !o5[3] && !o5[4]) return;
      let u3 = t3 === s17, c3 = r3;
      for (; !this.options.pedantic && c3 > 0 && n2[c3 - 1] === s17; ) c3--;
      let l3 = [...n2.slice(Math.max(0, c3 - 2), c3)].at(-1) ?? "", h4 = l3 === "*" || l3 === "_" || this.rules.inline.punctuation.test(l3);
      c3 < r3 && (t3 = l3);
      let p3 = c3 < r3 ? h4 : t3 === "*" || t3 === "_" || this.rules.inline.punctuation.test(t3);
      if (o5[4] && this.rules.other.unicodeAlphaNumeric.test(t3)) return;
      let f4 = o5[1] || o5[3] || "";
      if (!f4 || !t3 || p3) {
        let d2 = [...o5[0]].length - 1, P3, x3, L3 = d2, $3 = 0, k2 = 0, E2 = 0, m3 = 0, z4 = s17 === "*" ? "_" : "*", b2 = r3 - c3 + d2, R = !this.options.pedantic && !!l3.trim() && (!!f4 || s17 === "*" && !h4), S3 = s17 === "*" ? this.rules.inline.emStrongRDelimAst : this.rules.inline.emStrongRDelimUnd, M2 = r3 + d2;
        if (i3 < M2) return;
        n2 = n2.slice(-1 * e3.length + d2);
        let C4 = i3 - M2;
        for (S3.lastIndex = 0; (o5 = S3.exec(n2)) !== null && !(o5.index > C4); ) {
          if (P3 = o5[1] || o5[2] || o5[3] || o5[4] || o5[5] || o5[6], !P3) continue;
          x3 = [...P3].length;
          let G3 = x3 > L3 - d2, I2 = x3 <= k2 && !!((E2 + x3) % 3 || !(E2 % 3 || x3 % 3));
          if (I2) {
            for (; m3 < o5.index && n2[m3] !== z4; ) m3++;
            I2 = m3 >= o5.index;
          }
          if (o5[3] || o5[4]) {
            L3 += x3;
            continue;
          } else if ((o5[5] || o5[6] || R && G3) && b2 % 3 && !((b2 + x3) % 3)) {
            if (u3 && (o5[5] || o5[6])) break;
            I2 ? ($3 -= x3, k2 -= x3) : ($3 += x3, !this.options.pedantic && (o5[5] || o5[6]) && (k2 += x3, E2 = x3));
            continue;
          }
          if (I2 && L3 <= x3) {
            if (x3 !== k2 || S3.lastIndex > C4) break;
            k2 = 0, $3 -= x3, C4 = n2.indexOf(s17, S3.lastIndex);
            continue;
          }
          if (L3 -= x3, G3 && (k2 = 0), L3 > 0) continue;
          x3 = Math.min(x3, x3 + L3 + $3);
          let y3 = [...o5[0]][0].length, T2 = e3.slice(0, d2 + o5.index + y3 + x3);
          if (Math.min(d2, x3) % 2) {
            let A3 = T2.slice(1, -1);
            return { type: "em", raw: T2, text: A3, tokens: this.lexer.inlineTokens(A3) };
          }
          let F3 = T2.slice(2, -2);
          return { type: "strong", raw: T2, text: F3, tokens: this.lexer.inlineTokens(F3) };
        }
      }
    }
    codespan(e3) {
      if (e3.charCodeAt(0) !== 96) return;
      let n2 = this.rules.inline.code.exec(e3);
      if (n2) {
        let t3 = n2[2].replace(this.rules.other.newLineCharGlobal, " "), s17 = this.rules.other.nonSpaceChar.test(t3), r3 = this.rules.other.startingSpaceChar.test(t3) && this.rules.other.endingSpaceChar.test(t3);
        return s17 && r3 && (t3 = t3.substring(1, t3.length - 1)), { type: "codespan", raw: n2[0], text: t3 };
      }
    }
    br(e3) {
      let n2 = e3.charCodeAt(0);
      if (n2 !== 32 && n2 !== 92 && n2 !== 10) return;
      let t3 = this.rules.inline.br.exec(e3);
      if (t3) return { type: "br", raw: t3[0] };
    }
    del(e3, n2, t3 = "") {
      if (e3.charCodeAt(0) !== 126) return;
      let s17 = n2.length - e3.length, r3 = Be(this, n2);
      if (r3 <= s17) return;
      let i3 = this.rules.inline.delLDelim.exec(e3);
      if (!i3) return;
      if (!(i3[1] || "") || !t3 || t3 === "*" || t3 === "_" || s17 > 0 && n2[s17 - 1] === "_" || this.rules.inline.punctuation.test(t3)) {
        let u3 = [...i3[0]].length - 1, c3, l3, h4 = u3, p3 = this.rules.inline.delRDelim, f4 = s17 + u3;
        if (r3 < f4) return;
        n2 = n2.slice(-1 * e3.length + u3);
        let d2 = r3 - f4;
        for (p3.lastIndex = 0; (i3 = p3.exec(n2)) !== null && !(i3.index > d2); ) {
          if (c3 = i3[1] || i3[2] || i3[3] || i3[4] || i3[5] || i3[6], !c3 || (l3 = [...c3].length, l3 !== u3)) continue;
          if (i3[3] || i3[4]) {
            h4 += l3;
            continue;
          }
          if (h4 -= l3, h4 > 0) continue;
          l3 = Math.min(l3, l3 + h4);
          let P3 = [...i3[0]][0].length, x3 = e3.slice(0, u3 + i3.index + P3 + l3), L3 = x3.slice(u3, -u3);
          return { type: "del", raw: x3, text: L3, tokens: this.lexer.inlineTokens(L3) };
        }
      }
    }
    autolink(e3) {
      if (e3.charCodeAt(0) !== 60) return;
      let n2 = this.rules.inline.autolink.exec(e3);
      if (n2) {
        let t3, s17;
        return n2[2] === "@" ? (t3 = n2[1], s17 = "mailto:" + t3) : (t3 = n2[1], s17 = t3), { type: "link", raw: n2[0], text: t3, href: s17, autolink: true, tokens: [{ type: "text", raw: t3, text: t3 }] };
      }
    }
    url(e3) {
      let n2;
      if (n2 = this.rules.inline.url.exec(e3)) {
        let t3, s17;
        return n2[2] === "@" ? (t3 = n2[0], s17 = "mailto:" + t3) : (t3 = n2[0].slice(0, Ut(n2[0])), n2[1] === "www." ? s17 = "http://" + t3 : s17 = t3), { type: "link", raw: t3, text: t3, href: s17, autolink: true, tokens: [{ type: "text", raw: t3, text: t3 }] };
      }
    }
    inlineText(e3) {
      return dt(e3, this.rules.inline.text, this.lexer.state.inRawBlock);
    }
  };
  function dt(a7, e3, n2) {
    let t3 = e3.exec(a7);
    if (t3) return { type: "text", raw: t3[0], text: n2 ? t3[0] : Wt(t3[0]), escaped: n2 };
  }
  var q = class a5 {
    tokens;
    options;
    state;
    inlineQueue;
    tokenizer;
    #e;
    #t;
    #n = false;
    constructor(e3) {
      this.tokens = [], this.tokens.links = /* @__PURE__ */ Object.create(null), this.options = e3 || j2, this.options.tokenizer = this.options.tokenizer || new w2(), this.tokenizer = this.options.tokenizer, this.tokenizer.options = this.options, this.tokenizer.lexer = this, this.inlineQueue = [], this.state = { inLink: false, inRawBlock: false, linkEmitted: false, linkParenPossible: true, top: true, inBlockquote: false };
      let n2 = { other: O3, block: Te.normal, inline: J2.normal };
      this.options.pedantic ? (n2.block = Te.pedantic, n2.inline = J2.pedantic) : this.options.gfm && (n2.block = Te.gfm, this.options.breaks ? n2.inline = J2.breaks : n2.inline = J2.gfm), this.tokenizer.rules = n2;
    }
    #r(e3, n2) {
      let t3 = e3 === this.#t ? this.#n : e3.raw.endsWith(`
`);
      e3.raw += (t3 ? "" : `
`) + n2, this.#t = e3, this.#n = n2.length > 0 ? n2.endsWith(`
`) : true;
    }
    static get rules() {
      return { block: Te, inline: J2 };
    }
    static lex(e3, n2) {
      return new a5(n2).lex(e3);
    }
    static lexInline(e3, n2) {
      let t3 = new a5(n2);
      return e3.includes("\r") && (e3 = e3.replace(O3.carriageReturn, `
`)), t3.inlineTokens(e3);
    }
    lex(e3) {
      e3 = e3.replace(O3.carriageReturn, `
`), this.blockTokens(e3, this.tokens);
      for (let n2 = 0; n2 < this.inlineQueue.length; n2++) {
        let t3 = this.inlineQueue[n2];
        this.state.inRawBlock = false, this.inlineTokens(t3.src, t3.tokens);
      }
      return this.inlineQueue = [], this.tokens;
    }
    blockTokens(e3, n2 = [], t3 = false) {
      this.tokenizer.lexer = this;
      let s17 = this.state.lastToken;
      this.options.pedantic && (e3 = e3.replace(O3.tabCharGlobal, "    ").replace(O3.spaceLine, ""));
      let r3 = false, i3 = 0, o5 = 1 / 0, u3, c3 = this.options.gfm && !this.options.pedantic && this.tokenizer.paragraph === w2.prototype.paragraph;
      for (; e3; ) {
        if (e3.length < o5) o5 = e3.length;
        else {
          this.#s(e3.charCodeAt(0));
          break;
        }
        this.state.lastToken = n2.at(-1);
        let l3;
        if (this.options.extensions?.block?.some((p3) => (l3 = p3.call({ lexer: this }, e3, n2)) ? (e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false, true) : false)) continue;
        if (l3 = this.tokenizer.space(e3)) {
          e3 = e3.substring(l3.raw.length);
          let p3 = n2.at(-1);
          l3.raw.length === 1 && p3 !== void 0 ? (p3.raw += l3.raw, p3 === this.#t && (this.#n = l3.raw === `
`)) : (n2.push(l3), r3 = false);
          continue;
        }
        if (l3 = this.tokenizer.code(e3)) {
          e3 = e3.substring(l3.raw.length);
          let p3 = n2.at(-1);
          p3?.type === "paragraph" || p3?.type === "text" ? (this.#r(p3, l3.raw), p3.text += `
` + l3.text, this.inlineQueue.at(-1).src = p3.text, r3 && l3.raw.includes(`
`) && O3.lheadingContInterrupt.test(l3.raw) && (r3 = false)) : (n2.push(l3), r3 = false);
          continue;
        }
        if (l3 = this.tokenizer.fences(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.heading(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.hr(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.blockquote(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.list(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.html(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.def(e3)) {
          e3 = e3.substring(l3.raw.length);
          let p3 = n2.at(-1);
          p3?.type === "paragraph" || p3?.type === "text" ? (this.#r(p3, l3.raw), p3.text += `
` + l3.raw, this.inlineQueue.at(-1).src = p3.text, r3 && l3.raw.includes(`
`) && O3.lheadingContInterrupt.test(l3.raw) && (r3 = false)) : (this.tokens.links[l3.tag] || (this.tokens.links[l3.tag] = { href: l3.href, title: l3.title }), n2.push(l3), r3 = false);
          continue;
        }
        if (l3 = this.tokenizer.table(e3)) {
          e3 = e3.substring(l3.raw.length), n2.push(l3), r3 = false;
          continue;
        }
        if (r3 && e3.length < i3 && (r3 = false, i3 = 0), !r3) {
          if (l3 = this.tokenizer.lheading(e3)) {
            e3 = e3.substring(l3.raw.length), n2.push(l3), i3 = 0;
            continue;
          }
          this.state.lheadingTableStop ? (i3 = this.state.lheadingTableStop, this.state.lheadingTableStop = void 0) : i3 = 0;
        }
        let h4 = e3;
        if (this.options.extensions?.startBlock) {
          let p3 = 1 / 0, f4 = e3.slice(1), d2;
          this.options.extensions.startBlock.forEach((P3) => {
            d2 = P3.call({ lexer: this }, f4), typeof d2 == "number" && d2 >= 0 && (p3 = Math.min(p3, d2));
          }), p3 < 1 / 0 && p3 >= 0 && (h4 = e3.substring(0, p3 + 1));
        }
        if (this.state.top && (l3 = this.tokenizer.paragraph(h4))) {
          let p3 = n2.at(-1);
          (t3 || p3 === u3 && c3) && p3?.type === "paragraph" ? (this.#r(p3, l3.raw), p3.text += `
` + l3.text, this.inlineQueue.pop(), this.inlineQueue.at(-1).src = p3.text, u3 = p3) : (n2.push(l3), u3 = l3), t3 = h4.length !== e3.length, e3 = e3.substring(l3.raw.length), r3 = false;
          continue;
        }
        if (l3 = this.tokenizer.text(e3)) {
          e3 = e3.substring(l3.raw.length), e3.indexOf(`
`, 1) !== -1 && (this.#e ??= !this.options.pedantic && this.tokenizer.lheading === w2.prototype.lheading && this.tokenizer.space === w2.prototype.space && this.tokenizer.code === w2.prototype.code && this.tokenizer.hr === w2.prototype.hr && this.tokenizer.list === w2.prototype.list && this.tokenizer.html === w2.prototype.html && this.tokenizer.def === w2.prototype.def && this.tokenizer.table === w2.prototype.table && this.tokenizer.text === w2.prototype.text, this.#e && (r3 ? O3.lheadingLineInterrupt.test(l3.raw) && (r3 = false) : !O3.lheadingStartBlocker.test(l3.raw) && !O3.lheadingLineInterrupt.test(l3.raw) && (r3 = true)));
          let p3 = n2.at(-1);
          p3?.type === "text" ? (this.#r(p3, l3.raw), p3.text += `
` + l3.text, this.inlineQueue.pop(), this.inlineQueue.at(-1).src = p3.text) : n2.push(l3);
          continue;
        }
        if (e3) {
          this.#s(e3.charCodeAt(0));
          break;
        }
      }
      return this.state.top = true, this.state.rejectedTable = void 0, this.state.lastToken = s17, n2;
    }
    inline(e3, n2 = []) {
      return this.inlineQueue.push({ src: e3, tokens: n2 }), n2;
    }
    #o(e3) {
      if (!e3.includes("[")) return false;
      let n2 = this.tokenizer.rules.inline.link;
      for (let t3 of e3.matchAll(this.tokenizer.rules.inline.blockSkip)) if (n2.test(t3[0]) && e3.charAt(t3.index - 1) !== "!") return true;
      for (let t3 of e3.matchAll(this.tokenizer.rules.inline.reflinkSearch)) {
        let s17 = t3[0], r3 = s17.lastIndexOf("[");
        if (!(s17.charAt(0) === "!" || !Object.hasOwn(this.tokens.links, xe(s17.slice(r3 + 1, -1), this.options.pedantic))) && !(r3 > 1 && this.#o(s17.slice(1, r3 - 1)))) return true;
      }
      return false;
    }
    inlineTokens(e3, n2 = []) {
      this.tokenizer.lexer = this;
      let t3 = this.state.linkParenPossible;
      this.state.linkParenPossible = e3.includes(")");
      try {
        return this.#l(e3, n2);
      } finally {
        this.state.linkParenPossible = t3;
      }
    }
    #l(e3, n2) {
      let t3 = e3.includes("*") || e3.includes("_") || e3.includes("~"), s17 = e3.indexOf("<"), r3 = s17 !== -1 && e3.indexOf("<", s17 + 1) !== -1 ? { src: e3, currentSrc: e3 } : void 0, i3 = this.tokenizer.emStrong === w2.prototype.emStrong && this.tokenizer.del === w2.prototype.del, o5 = t3 || this.options.hooks?.emStrongMask || !i3 ? this.#c(e3, r3) : e3;
      if (!t3 && !r3) return this.#a(e3, o5, n2, false);
      let u3 = t3 && i3 && !this.options.extensions?.inline?.length && this.tokenizer.escape === w2.prototype.escape && this.tokenizer.tag === w2.prototype.tag && this.tokenizer.link === w2.prototype.link && this.tokenizer.reflink === w2.prototype.reflink && this.tokenizer.codespan === w2.prototype.codespan && this.tokenizer.br === w2.prototype.br && this.tokenizer.autolink === w2.prototype.autolink && this.tokenizer.url === w2.prototype.url && this.tokenizer.inlineText === w2.prototype.inlineText, c3 = this.tokenizer;
      Qt(c3, t3 ? o5 : void 0, r3);
      try {
        return this.#a(e3, o5, n2, u3, r3);
      } finally {
        Kt(c3);
      }
    }
    #i(e3, n2) {
      let t3 = e3.at(-1);
      t3?.type === "text" && !!t3.escaped === this.state.inRawBlock ? (t3.raw += n2, t3.text += n2) : e3.push({ type: "text", raw: n2, text: n2, escaped: this.state.inRawBlock });
    }
    #a(e3, n2, t3, s17, r3) {
      let i3 = this.tokenizer.url === w2.prototype.url && this.tokenizer.inlineText === w2.prototype.inlineText && vt(this.tokenizer.rules.inline), o5 = e3.length, u3 = i3 && e3.includes("@") ? e3.matchAll(i3.bare) : void 0, c3 = u3?.next().value, l3 = false, h4 = "", p3 = 1 / 0, f4 = -1;
      for (; e3; ) {
        if (r3 && (r3.currentSrc = e3), e3.length < p3) p3 = e3.length;
        else {
          this.#s(e3.charCodeAt(0));
          break;
        }
        l3 || (h4 = ""), l3 = false;
        let d2;
        if (this.options.extensions?.inline?.some((k2) => (d2 = k2.call({ lexer: this }, e3, t3)) ? (e3 = e3.substring(d2.raw.length), t3.push(d2), true) : false)) continue;
        if (d2 = this.tokenizer.escape(e3)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.tag(e3)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.link(e3)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.reflink(e3, this.tokens.links)) {
          e3 = e3.substring(d2.raw.length);
          let k2 = t3.at(-1);
          d2.type === "text" && k2?.type === "text" ? (k2.raw += d2.raw, k2.text += d2.text) : t3.push(d2);
          continue;
        }
        let P3 = s17 ? e3[0] : "";
        if (P3 === "*" || P3 === "_") {
          let k2 = n2.length - e3.length;
          if (Me(this.tokenizer, n2, P3) <= k2) {
            let m3 = 1;
            for (; m3 < e3.length && e3.charCodeAt(m3) === P3.charCodeAt(0); ) m3++;
            this.#i(t3, e3.substring(0, m3)), e3 = e3.substring(m3), h4 = P3, l3 = true;
            continue;
          } else if (k2 >= f4) {
            let m3 = false;
            if (P3 === "_" && u3 && !this.state.inLink) {
              for (; c3 && c3.index + c3[0].length <= k2; ) c3 = u3.next().value;
              m3 = !!c3 && c3.index + c3[1].length <= k2;
            }
            if (!m3) {
              let z4 = 1;
              for (; z4 < e3.length && e3.charCodeAt(z4) === P3.charCodeAt(0); ) z4++;
              if (f4 = k2 + z4, z4 > 2) {
                let b2 = Xt(this.tokenizer, n2, P3, k2 + z4), R = z4 - b2;
                if (R > 0) {
                  this.#i(t3, e3.slice(0, R)), e3 = e3.slice(R), P3 !== "_" && (h4 = P3), l3 = true;
                  continue;
                }
              }
            }
          }
        } else if (P3 === "~") {
          let k2 = n2.length - e3.length;
          if (Be(this.tokenizer, n2) <= k2) {
            let m3 = 1;
            for (; m3 < e3.length && e3.charCodeAt(m3) === 126; ) m3++;
            this.#i(t3, e3.substring(0, m3)), e3 = e3.substring(m3), h4 = P3, l3 = true;
            continue;
          }
        }
        if (d2 = this.tokenizer.emStrong(e3, n2, h4)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.codespan(e3)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.br(e3)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.del(e3, n2, h4)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        if (d2 = this.tokenizer.autolink(e3)) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        let x3 = 1 / 0, L3 = 1 / 0;
        if (u3 && !this.state.inLink) {
          let k2 = o5 - e3.length;
          for (; c3 && c3.index + c3[0].length <= k2; ) c3 = u3.next().value;
          c3 && (x3 = c3.index + c3[1].length - k2, L3 = c3.index + c3[0].length - k2);
        }
        if (!this.state.inLink && (!i3 || x3 <= 0 || i3.urlStart.test(e3)) && (d2 = this.tokenizer.url(e3))) {
          e3 = e3.substring(d2.raw.length), t3.push(d2);
          continue;
        }
        let $3 = e3;
        if (this.options.extensions?.startInline) {
          let k2 = 1 / 0, E2 = e3.slice(1), m3;
          this.options.extensions.startInline.forEach((z4) => {
            m3 = z4.call({ lexer: this }, E2), typeof m3 == "number" && m3 >= 0 && (k2 = Math.min(k2, m3));
          }), k2 < 1 / 0 && k2 >= 0 && ($3 = e3.substring(0, k2 + 1));
        }
        if (x3 > 0 && L3 < $3.length && ($3 = $3.slice(0, x3)), d2 = i3 ? dt($3, i3.text, this.state.inRawBlock) : this.tokenizer.inlineText($3), d2) {
          if (e3 = e3.substring(d2.raw.length), d2.raw.slice(-1) !== "_") {
            let E2 = d2.raw, m3 = E2.charCodeAt(E2.length - 1);
            h4 = m3 >= 56320 && m3 <= 57343 && E2.length >= 2 && E2.charCodeAt(E2.length - 2) >= 55296 && E2.charCodeAt(E2.length - 2) <= 56319 ? E2.slice(-2) : E2.slice(-1);
          }
          l3 = true;
          let k2 = t3.at(-1);
          k2?.type === "text" ? (k2.raw += d2.raw, k2.text += d2.text) : t3.push(d2);
          continue;
        }
        if (e3) {
          this.#s(e3.charCodeAt(0));
          break;
        }
      }
      return t3;
    }
    #u(e3, n2, t3) {
      let { blockSkip: s17, tag: r3, autolink: i3 } = this.tokenizer.rules.inline, o5 = r3 === Ne, u3 = i3 === ht, c3 = t3 && e3 !== n2, l3 = "", h4 = 0, p3;
      for (s17.lastIndex = 0; p3 = s17.exec(e3); ) {
        let f4 = p3.index + (p3[2] ? p3[2].length : 0), d2 = p3.index + p3[0].length;
        if (e3.charAt(f4) === "<") {
          let P3 = !o5 || !t3 || we(t3, f4), x3 = !u3 || !t3 || p3[0] !== "<" || c3 && (t3.lastGt ??= n2.lastIndexOf(">")) > f4;
          if (!P3 && !x3) {
            s17.lastIndex = f4 + 1;
            continue;
          }
          let L3 = n2.slice(f4), $3 = P3 && r3.exec(L3) || x3 && i3.exec(L3);
          if (!$3) {
            s17.lastIndex = f4 + 1;
            continue;
          }
          d2 = f4 + $3[0].length, s17.lastIndex = d2;
        }
        l3 += e3.slice(h4, f4) + "[" + "a".repeat(d2 - f4 - 2) + "]", h4 = d2;
      }
      return l3 + e3.slice(h4);
    }
    #c(e3, n2) {
      let t3 = e3;
      if (this.tokens.links && e3.includes("[")) {
        let s17 = this.tokenizer.rules.inline.reflinkSearch, r3 = (i3) => {
          let o5 = i3.lastIndexOf("[");
          if (!Object.hasOwn(this.tokens.links, xe(i3.slice(o5 + 1, -1), this.options.pedantic))) return i3;
          if (o5 > 1 && i3.charAt(0) !== "!") {
            let u3 = i3.slice(1, o5 - 1);
            if (this.#o(u3)) return "[" + u3.replace(s17, r3) + "][" + "a".repeat(i3.length - o5 - 2) + "]";
          }
          return "[" + "a".repeat(i3.length - 2) + "]";
        };
        t3 = t3.replace(s17, r3);
      }
      return t3 = t3.replace(this.tokenizer.rules.inline.anyPunctuationOutsideCode, (s17, r3, i3) => i3 ? "+".repeat(s17.length) : r3 ? r3 + s17.slice(r3.length, -r3.length).replaceAll("`", "+") + r3 : s17), t3 = this.#u(t3, e3, n2), t3 = this.options.hooks?.emStrongMask?.call({ lexer: this }, t3) ?? t3, t3;
    }
    #s(e3) {
      let n2 = "Infinite loop on byte: " + e3;
      if (this.options.silent) console.error(n2);
      else throw new Error(n2);
    }
  };
  function ft(a7, e3 = false) {
    let n2;
    for (let t3 = 0; t3 < a7.length; t3++) {
      let s17 = a7[t3], r3 = s17;
      if (s17.type === "codespan" || s17.type === "escape" || e3 && s17.type === "text") {
        let i3 = D3(s17.text, true);
        i3 !== s17.text && (r3 = { ...s17, text: i3 });
      } else if (s17.type === "link" && s17.autolink) {
        let i3 = D3(s17.text, true), o5 = s17.tokens, u3 = o5 && (o5.length === 1 && o5[0].type === "text" && o5[0].text === s17.text ? i3 !== s17.text ? [{ ...o5[0], text: i3 }] : o5 : ft(o5, true));
        (i3 !== s17.text || u3 !== o5) && (r3 = u3 !== o5 ? { ...s17, text: i3, tokens: u3 } : { ...s17, text: i3 });
      } else if ("tokens" in s17 && s17.tokens) {
        let i3 = ft(s17.tokens, e3);
        i3 !== s17.tokens && (r3 = { ...s17, tokens: i3 });
      }
      r3 !== s17 ? (n2 || (n2 = a7.slice(0, t3)), n2.push(r3)) : n2 && n2.push(s17);
    }
    return n2 || a7;
  }
  var K = class {
    options;
    parser;
    constructor(e3) {
      this.options = e3 || j2;
    }
    space(e3) {
      return "";
    }
    code({ text: e3, lang: n2, escaped: t3 }) {
      let s17 = (n2 || "").trim().match(O3.notSpaceStart)?.[0], r3 = e3 ? e3.replace(O3.endingNewline, "") + `
` : "";
      return s17 ? '<pre><code class="language-' + D3(s17) + '">' + (t3 ? r3 : D3(r3, true)) + `</code></pre>
` : "<pre><code>" + (t3 ? r3 : D3(r3, true)) + `</code></pre>
`;
    }
    blockquote({ tokens: e3 }) {
      return `<blockquote>
${this.parser.parse(e3)}</blockquote>
`;
    }
    html({ text: e3 }) {
      return e3;
    }
    def(e3) {
      return "";
    }
    heading({ tokens: e3, depth: n2 }) {
      return `<h${n2}>${this.parser.parseInline(e3)}</h${n2}>
`;
    }
    hr(e3) {
      return `<hr>
`;
    }
    list(e3) {
      let n2 = e3.ordered, t3 = e3.start, s17 = "";
      for (let o5 = 0; o5 < e3.items.length; o5++) {
        let u3 = e3.items[o5];
        s17 += this.listitem(u3);
      }
      let r3 = n2 ? "ol" : "ul", i3 = n2 && t3 !== 1 ? ' start="' + t3 + '"' : "";
      return "<" + r3 + i3 + `>
` + s17 + "</" + r3 + `>
`;
    }
    listitem(e3) {
      return `<li>${this.parser.parse(e3.tokens)}</li>
`;
    }
    checkbox({ checked: e3 }) {
      return "<input " + (e3 ? 'checked="" ' : "") + 'disabled="" type="checkbox"> ';
    }
    paragraph({ tokens: e3 }) {
      return `<p>${this.parser.parseInline(e3)}</p>
`;
    }
    table(e3) {
      let n2 = "", t3 = "";
      for (let r3 = 0; r3 < e3.header.length; r3++) t3 += this.tablecell(e3.header[r3]);
      n2 += this.tablerow({ text: t3 });
      let s17 = "";
      for (let r3 = 0; r3 < e3.rows.length; r3++) {
        let i3 = e3.rows[r3];
        t3 = "";
        for (let o5 = 0; o5 < i3.length; o5++) t3 += this.tablecell(i3[o5]);
        s17 += this.tablerow({ text: t3 });
      }
      return s17 && (s17 = `<tbody>${s17}</tbody>`), `<table>
<thead>
` + n2 + `</thead>
` + s17 + `</table>
`;
    }
    tablerow({ text: e3 }) {
      return `<tr>
${e3}</tr>
`;
    }
    tablecell(e3) {
      let n2 = this.parser.parseInline(e3.tokens), t3 = e3.header ? "th" : "td";
      return (e3.align ? `<${t3} align="${e3.align}">` : `<${t3}>`) + n2 + `</${t3}>
`;
    }
    strong({ tokens: e3 }) {
      return `<strong>${this.parser.parseInline(e3)}</strong>`;
    }
    em({ tokens: e3 }) {
      return `<em>${this.parser.parseInline(e3)}</em>`;
    }
    codespan({ text: e3 }) {
      return `<code>${D3(e3, true)}</code>`;
    }
    br(e3) {
      return "<br>";
    }
    del({ tokens: e3 }) {
      return `<del>${this.parser.parseInline(e3)}</del>`;
    }
    link({ href: e3, title: n2, text: t3, tokens: s17, autolink: r3 }) {
      let i3 = r3 ? D3(t3, true) : this.parser.parseInline(s17), o5 = it(e3);
      if (o5 === null) return i3;
      e3 = D3(o5, r3);
      let u3 = '<a href="' + e3 + '"';
      return n2 && (u3 += ' title="' + D3(n2) + '"'), u3 += ">" + i3 + "</a>", u3;
    }
    image({ href: e3, title: n2, text: t3, tokens: s17 }) {
      s17 && (t3 = this.parser.parseInline(ft(s17), this.parser.textRenderer));
      let r3 = it(e3);
      if (r3 === null) return D3(t3);
      e3 = r3;
      let i3 = `<img src="${D3(e3)}" alt="${D3(t3)}"`;
      return n2 && (i3 += ` title="${D3(n2)}"`), i3 += ">", i3;
    }
    text(e3) {
      return "tokens" in e3 && e3.tokens ? this.parser.parseInline(e3.tokens) : "escaped" in e3 && e3.escaped ? e3.text : D3(e3.text);
    }
  };
  var Y = class {
    parser;
    strong({ text: e3, tokens: n2 }) {
      return n2 ? this.parser.parseInline(n2, this) : e3;
    }
    em({ text: e3, tokens: n2 }) {
      return n2 ? this.parser.parseInline(n2, this) : e3;
    }
    codespan({ text: e3 }) {
      return e3;
    }
    del({ text: e3, tokens: n2 }) {
      return n2 ? this.parser.parseInline(n2, this) : e3;
    }
    html({ text: e3 }) {
      return e3;
    }
    text({ text: e3 }) {
      return e3;
    }
    link({ text: e3, tokens: n2 }) {
      return n2 ? this.parser.parseInline(n2, this) : e3;
    }
    image({ text: e3, tokens: n2 }) {
      return n2 ? this.parser.parseInline(n2, this) : e3;
    }
    br() {
      return `
`;
    }
    checkbox({ raw: e3 }) {
      return e3;
    }
  };
  var H2 = class a6 {
    options;
    renderer;
    textRenderer;
    constructor(e3) {
      this.options = e3 || j2, this.options.renderer = this.options.renderer || new K(), this.renderer = this.options.renderer, this.renderer.options = this.options, this.renderer.parser = this, this.textRenderer = new Y(), this.textRenderer.parser = this;
    }
    static parse(e3, n2) {
      return new a6(n2).parse(e3);
    }
    static parseInline(e3, n2) {
      return new a6(n2).parseInline(e3);
    }
    parse(e3) {
      this.renderer.parser = this;
      let n2 = "";
      for (let t3 = 0; t3 < e3.length; t3++) {
        let s17 = e3[t3], r3 = this.options.extensions?.renderers;
        if (r3 && Object.hasOwn(r3, s17.type) && r3[s17.type]) {
          let o5 = s17, u3 = r3[o5.type].call({ parser: this }, o5);
          if (u3 !== false || !["space", "hr", "heading", "code", "table", "blockquote", "list", "checkbox", "html", "def", "paragraph", "text"].includes(o5.type)) {
            n2 += u3 === false ? "" : u3 ?? "";
            continue;
          }
        }
        let i3 = s17;
        switch (i3.type) {
          case "space": {
            n2 += this.renderer.space(i3);
            break;
          }
          case "hr": {
            n2 += this.renderer.hr(i3);
            break;
          }
          case "heading": {
            n2 += this.renderer.heading(i3);
            break;
          }
          case "code": {
            n2 += this.renderer.code(i3);
            break;
          }
          case "table": {
            n2 += this.renderer.table(i3);
            break;
          }
          case "blockquote": {
            n2 += this.renderer.blockquote(i3);
            break;
          }
          case "list": {
            n2 += this.renderer.list(i3);
            break;
          }
          case "checkbox": {
            n2 += this.renderer.checkbox(i3);
            break;
          }
          case "html": {
            n2 += this.renderer.html(i3);
            break;
          }
          case "def": {
            n2 += this.renderer.def(i3);
            break;
          }
          case "paragraph": {
            n2 += this.renderer.paragraph(i3);
            break;
          }
          case "text": {
            n2 += this.renderer.text(i3);
            break;
          }
          default: {
            let o5 = 'Token with "' + i3.type + '" type was not found.';
            if (this.options.silent) return console.error(o5), "";
            throw new Error(o5);
          }
        }
      }
      return n2;
    }
    parseInline(e3, n2 = this.renderer) {
      n2.parser = this;
      let t3 = "";
      for (let s17 = 0; s17 < e3.length; s17++) {
        let r3 = e3[s17], i3 = this.options.extensions?.renderers;
        if (i3 && Object.hasOwn(i3, r3.type) && i3[r3.type]) {
          let u3 = i3[r3.type].call({ parser: this }, r3);
          if (u3 !== false || !["escape", "html", "link", "image", "checkbox", "strong", "em", "codespan", "br", "del", "text"].includes(r3.type)) {
            t3 += u3 === false ? "" : u3 ?? "";
            continue;
          }
        }
        let o5 = r3;
        switch (o5.type) {
          case "escape": {
            t3 += n2.text(o5);
            break;
          }
          case "html": {
            t3 += n2.html(o5);
            break;
          }
          case "link": {
            t3 += n2.link(o5);
            break;
          }
          case "image": {
            t3 += n2.image(o5);
            break;
          }
          case "checkbox": {
            t3 += n2.checkbox(o5);
            break;
          }
          case "strong": {
            t3 += n2.strong(o5);
            break;
          }
          case "em": {
            t3 += n2.em(o5);
            break;
          }
          case "codespan": {
            t3 += n2.codespan(o5);
            break;
          }
          case "br": {
            t3 += n2.br(o5);
            break;
          }
          case "del": {
            t3 += n2.del(o5);
            break;
          }
          case "text": {
            t3 += n2.text(o5);
            break;
          }
          default: {
            let u3 = 'Token with "' + o5.type + '" type was not found.';
            if (this.options.silent) return console.error(u3), "";
            throw new Error(u3);
          }
        }
      }
      return t3;
    }
  };
  var Z = class {
    options;
    block;
    constructor(e3) {
      this.options = e3 || j2;
    }
    static passThroughHooks = /* @__PURE__ */ new Set(["preprocess", "postprocess", "processAllTokens", "emStrongMask"]);
    static passThroughHooksRespectAsync = /* @__PURE__ */ new Set(["preprocess", "postprocess", "processAllTokens"]);
    preprocess(e3) {
      return e3;
    }
    postprocess(e3) {
      return e3;
    }
    processAllTokens(e3) {
      return e3;
    }
    emStrongMask(e3) {
      return e3;
    }
    provideLexer(e3 = this.block) {
      return e3 ? q.lex : q.lexInline;
    }
    provideParser(e3 = this.block) {
      return e3 ? H2.parse : H2.parseInline;
    }
  };
  var gr = /* @__PURE__ */ new Set(["options", "parser"]);
  var kr = /* @__PURE__ */ new Set(["options", "rules", "lexer"]);
  var mr = /* @__PURE__ */ new Set(["options", "block"]);
  function ne(a7, e3) {
    if (Array.isArray(e3)) for (let n2 = 0; n2 < e3.length; n2++) a7.push(e3[n2]);
    else a7.push(e3);
  }
  var Pe = class {
    #e = 0;
    defaults = fe();
    options = this.setOptions;
    parse = this.#t(true);
    parseInline = this.#t(false);
    Parser = H2;
    Renderer = K;
    TextRenderer = Y;
    Lexer = q;
    Tokenizer = w2;
    Hooks = Z;
    constructor(...e3) {
      this.use(...e3);
    }
    walkTokens(e3, n2) {
      return this.walkTokensWithExtensions(e3, n2, this.defaults.extensions);
    }
    walkTokensWithExtensions(e3, n2, t3) {
      let s17 = [];
      for (let r3 of e3) switch (ne(s17, n2.call(this, r3)), r3.type) {
        case "table": {
          let i3 = r3;
          for (let o5 of i3.header) ne(s17, this.walkTokensWithExtensions(o5.tokens, n2, t3));
          for (let o5 of i3.rows) for (let u3 of o5) ne(s17, this.walkTokensWithExtensions(u3.tokens, n2, t3));
          break;
        }
        case "list": {
          let i3 = r3;
          ne(s17, this.walkTokensWithExtensions(i3.items, n2, t3));
          break;
        }
        default: {
          let i3 = r3, o5 = t3?.childTokens && Object.hasOwn(t3.childTokens, i3.type) ? t3.childTokens[i3.type] : void 0;
          o5 ? o5.forEach((u3) => {
            if (i3[u3]) {
              let c3 = i3[u3].flat(1 / 0);
              ne(s17, this.walkTokensWithExtensions(c3, n2, t3));
            }
          }) : i3.tokens && ne(s17, this.walkTokensWithExtensions(i3.tokens, n2, t3));
        }
      }
      return s17;
    }
    use(...e3) {
      let n2 = this.defaults.extensions || { renderers: /* @__PURE__ */ Object.create(null), childTokens: /* @__PURE__ */ Object.create(null) };
      return e3.forEach((t3) => {
        let s17 = { ...t3 };
        if (s17.async = this.defaults.async || s17.async || false, t3.extensions && (t3.extensions.forEach((r3) => {
          if (!r3.name) throw new Error("extension name required");
          if ("renderer" in r3 && r3.renderer) {
            let i3 = r3.renderer, o5 = n2.renderers[r3.name];
            o5 ? n2.renderers[r3.name] = function(...u3) {
              let c3 = i3.apply(this, u3);
              return c3 === false && (c3 = o5.apply(this, u3)), c3;
            } : n2.renderers[r3.name] = i3;
          }
          if ("tokenizer" in r3 && r3.tokenizer) {
            if (!r3.level || r3.level !== "block" && r3.level !== "inline") throw new Error("extension level must be 'block' or 'inline'");
            let i3 = n2[r3.level];
            i3 ? i3.unshift(r3.tokenizer) : n2[r3.level] = [r3.tokenizer], r3.start && (r3.level === "block" ? n2.startBlock ? n2.startBlock.push(r3.start) : n2.startBlock = [r3.start] : r3.level === "inline" && (n2.startInline ? n2.startInline.push(r3.start) : n2.startInline = [r3.start]));
          }
          "childTokens" in r3 && r3.childTokens && (n2.childTokens[r3.name] = r3.childTokens);
        }), s17.extensions = n2), t3.renderer) {
          let r3 = this.defaults.renderer || new K(this.defaults);
          for (let i3 in t3.renderer) {
            if (!(i3 in r3) || i3 in Object.prototype) throw new Error(`renderer '${i3}' does not exist`);
            if (gr.has(i3)) continue;
            let o5 = i3, u3 = t3.renderer[o5];
            if (u3 === void 0) continue;
            let c3 = r3[o5];
            r3[o5] = (...l3) => {
              let h4 = u3.apply(r3, l3);
              return h4 === false && (h4 = c3.apply(r3, l3)), h4 === false ? "" : h4 ?? "";
            };
          }
          s17.renderer = r3;
        }
        if (t3.tokenizer) {
          let r3 = this.defaults.tokenizer || new w2(this.defaults);
          for (let i3 in t3.tokenizer) {
            if (!(i3 in r3) || i3 in Object.prototype) throw new Error(`tokenizer '${i3}' does not exist`);
            if (kr.has(i3)) continue;
            let o5 = i3, u3 = t3.tokenizer[o5];
            if (u3 === void 0) continue;
            let c3 = r3[o5];
            r3[o5] = (...l3) => {
              let h4 = u3.apply(r3, l3);
              return h4 === false && (h4 = c3.apply(r3, l3)), h4;
            };
          }
          s17.tokenizer = r3;
        }
        if (t3.hooks) {
          let r3 = this.defaults.hooks || new Z();
          for (let i3 in t3.hooks) {
            if (!(i3 in r3) || i3 in Object.prototype) throw new Error(`hook '${i3}' does not exist`);
            if (mr.has(i3)) continue;
            let o5 = i3, u3 = t3.hooks[o5];
            if (u3 === void 0) continue;
            let c3 = r3[o5];
            if (Z.passThroughHooks.has(i3)) {
              let l3 = Z.passThroughHooksRespectAsync.has(i3);
              r3[o5] = function(h4) {
                let p3 = (this && typeof this == "object" ? "options" in this && this.options ? this : "lexer" in this ? this.lexer?.options?.hooks : void 0 : void 0) ?? r3;
                if (l3 && p3.options.async) return (async () => {
                  let d2 = await u3.call(p3, h4);
                  return c3.call(p3, d2);
                })();
                let f4 = u3.call(p3, h4);
                return c3.call(p3, f4);
              };
            } else r3[o5] = function(...l3) {
              let h4 = this && typeof this == "object" && this.options ? this : r3;
              if (h4.options.async) return (async () => {
                let f4 = await u3.apply(h4, l3);
                return f4 === false && (f4 = await c3.apply(h4, l3)), f4;
              })();
              let p3 = u3.apply(h4, l3);
              return p3 === false && (p3 = c3.apply(h4, l3)), p3;
            };
          }
          s17.hooks = r3;
        }
        if (t3.walkTokens) {
          let r3 = this.defaults.walkTokens, i3 = t3.walkTokens;
          s17.walkTokens = function(o5) {
            let u3 = [];
            return ne(u3, i3.call(this, o5)), r3 && ne(u3, r3.call(this, o5)), u3;
          };
        }
        this.defaults = { ...this.defaults, ...s17 };
      }), this;
    }
    setOptions(e3) {
      return this.defaults = { ...this.defaults, ...e3 }, this;
    }
    lexer(e3, n2) {
      return q.lex(e3, n2 ?? this.defaults);
    }
    parser(e3, n2) {
      return H2.parse(e3, n2 ?? this.defaults);
    }
    #t(e3) {
      return (t3, s17) => {
        let r3 = { ...s17 }, i3 = { ...this.defaults, ...r3 }, o5 = this.#n(!!i3.silent, !!i3.async);
        if (this.defaults.async === true && r3.async === false) return o5(new Error("marked(): The async option was set to true by an extension. Remove async: false from the parse options object to return a Promise."));
        if (typeof t3 > "u" || t3 === null) return o5(new Error("marked(): input parameter is undefined or null"));
        if (typeof t3 != "string") return o5(new Error("marked(): input parameter is of type " + Object.prototype.toString.call(t3) + ", string expected"));
        if (i3.hooks && ((i3.async || this.#e || i3.hooks !== this.defaults.hooks) && Object.getPrototypeOf(i3.hooks) === Z.prototype && (i3.hooks = Object.assign(Object.create(Z.prototype), i3.hooks)), i3.hooks.options = i3, i3.hooks.block = e3), i3.async) return (async () => {
          let c3 = i3.hooks ? await i3.hooks.preprocess(t3) : t3, h4 = await (i3.hooks ? await i3.hooks.provideLexer(e3) : e3 ? q.lex : q.lexInline)(c3, i3), p3 = i3.hooks ? await i3.hooks.processAllTokens(h4) : h4;
          i3.walkTokens && await Promise.all(this.walkTokensWithExtensions(p3, i3.walkTokens, i3.extensions));
          let d2 = await (i3.hooks ? await i3.hooks.provideParser(e3) : e3 ? H2.parse : H2.parseInline)(p3, i3);
          return i3.hooks ? await i3.hooks.postprocess(d2) : d2;
        })().catch(o5);
        let u3 = i3.hooks;
        try {
          u3 && (this.#e++, t3 = u3.preprocess(t3));
          let l3 = (i3.hooks ? i3.hooks.provideLexer(e3) : e3 ? q.lex : q.lexInline)(t3, i3);
          i3.hooks && (l3 = i3.hooks.processAllTokens(l3)), i3.walkTokens && this.walkTokensWithExtensions(l3, i3.walkTokens, i3.extensions);
          let p3 = (i3.hooks ? i3.hooks.provideParser(e3) : e3 ? H2.parse : H2.parseInline)(l3, i3);
          return i3.hooks && (p3 = i3.hooks.postprocess(p3)), p3;
        } catch (c3) {
          return o5(c3);
        } finally {
          u3 && this.#e--;
        }
      };
    }
    #n(e3, n2) {
      return (t3) => {
        let s17 = t3 instanceof Error ? t3 : new Error(String(t3)), r3 = s17.message + `
Please report this to https://github.com/markedjs/marked.`;
        if (e3) {
          let i3 = "<p>An error occurred:</p><pre>" + D3(r3, true) + "</pre>";
          return n2 ? Promise.resolve(i3) : i3;
        }
        try {
          s17.message = r3;
        } catch {
        }
        if (n2) return Promise.reject(s17);
        throw s17;
      };
    }
  };
  var ce = new Pe();
  function _3(a7, e3) {
    return ce.parse(a7, e3);
  }
  function xr(a7, e3) {
    return ce.parseInline(a7, e3);
  }
  _3.options = _3.setOptions = function(a7) {
    return ce.setOptions(a7), _3.defaults = ce.defaults, Ue(_3.defaults), _3;
  };
  _3.getDefaults = fe;
  _3.defaults = j2;
  function br(...a7) {
    return ce.use(...a7), _3.defaults = ce.defaults, Ue(_3.defaults), _3;
  }
  _3.use = br;
  _3.walkTokens = function(a7, e3) {
    return ce.walkTokens(a7, e3);
  };
  _3.parseInline = xr;
  _3.Parser = H2;
  _3.parser = H2.parse;
  _3.Renderer = K;
  _3.TextRenderer = Y;
  _3.Lexer = q;
  _3.lexer = q.lex;
  _3.Tokenizer = w2;
  _3.Hooks = Z;
  _3.parse = _3;
  var cs = _3.options;
  var ps = _3.setOptions;
  var hs = _3.walkTokens;
  var ds = _3.parseInline;
  var gs = H2.parse;
  var ks = q.lex;

  // src/board/shared/markdown.ts
  var LINK_PROTOCOLS = /* @__PURE__ */ new Set(["http:", "https:", "mailto:"]);
  function sanitizeMarkdownHref(raw) {
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (!value || /[\u0000-\u001f\u007f]/.test(value) || value.includes("\\")) return null;
    const compact = value.replace(/[\s\u0000-\u001f\u007f]+/g, "");
    if (/^(javascript|vbscript|data|file):/i.test(compact)) return null;
    if (compact.startsWith("#") || compact.startsWith("./") || compact.startsWith("../")) return value;
    if (compact.startsWith("/") && !compact.startsWith("//")) {
      try {
        const resolved = new URL(value, "http://127.0.0.1:4317/");
        if (resolved.origin !== "http://127.0.0.1:4317") return null;
      } catch {
        return null;
      }
      return value;
    }
    try {
      const parsed = new URL(value);
      return LINK_PROTOCOLS.has(parsed.protocol) ? value : null;
    } catch {
      return null;
    }
  }
  function text(value) {
    return { kind: "text", text: value === void 0 || value === null ? "" : String(value) };
  }
  function element(tag, children, extra = {}) {
    return { kind: "element", tag, children, ...extra };
  }
  function mapTokens(tokens) {
    const result = [];
    for (const token of tokens ?? []) {
      const node = mapToken(token);
      if (node) result.push(node);
    }
    return result;
  }
  function mapToken(token) {
    const generic = token;
    switch (token.type) {
      case "space":
      case "def":
        return null;
      case "escape":
        return text(token.text);
      case "html": {
        const html = token;
        return text(typeof html.text === "string" ? html.text : html.raw);
      }
      case "text": {
        const raw = token;
        if (Array.isArray(raw.tokens) && raw.tokens.length > 0) {
          return element("span", mapTokens(raw.tokens));
        }
        return text(raw.text ?? raw.raw);
      }
      case "strong":
        return element("strong", mapTokens(token.tokens));
      case "em":
        return element("em", mapTokens(token.tokens));
      case "del":
        return element("del", mapTokens(token.tokens));
      case "codespan":
        return element("code", [text(token.text)]);
      case "br":
        return element("br", []);
      case "hr":
        return element("hr", []);
      case "code": {
        const code = token;
        return element("pre", [element("code", [text(code.text)])]);
      }
      case "blockquote":
        return element("blockquote", mapTokens(token.tokens));
      case "heading": {
        const heading = token;
        const depth = Math.max(1, Math.min(6, heading.depth));
        return element(`h${depth}`, mapTokens(heading.tokens));
      }
      case "paragraph":
        return element("p", mapTokens(token.tokens));
      case "list": {
        const list = token;
        const children = [];
        for (const item of list.items) {
          const itemTokens = item.tokens ?? [];
          const content = mapTokens(itemTokens);
          if (item.task) content.unshift(text(item.checked ? "[x] " : "[ ] "));
          children.push(element("li", content));
        }
        return element(list.ordered ? "ol" : "ul", children, typeof list.start === "number" && list.ordered ? { start: list.start } : {});
      }
      case "list_item":
        return element("li", mapTokens(token.tokens));
      case "table": {
        const table = token;
        const headCells = table.header.map((cell) => element("th", mapTokens(cell.tokens)));
        const bodyRows = table.rows.map((row) => element("tr", row.map((cell) => element("td", mapTokens(cell.tokens)))));
        return element("table", [
          element("thead", [element("tr", headCells)]),
          ...bodyRows.length ? [element("tbody", bodyRows)] : []
        ]);
      }
      case "link": {
        const link = token;
        const children = mapTokens(link.tokens);
        const href = sanitizeMarkdownHref(link.href);
        if (!href) {
          return element("span", [...children, ...link.href ? [text(` (${link.href})`)] : []]);
        }
        return element("a", children, {
          href,
          ...typeof link.title === "string" && link.title ? { title: link.title } : {}
        });
      }
      case "image": {
        const image = token;
        const alt = typeof image.text === "string" ? image.text : "";
        return text(alt ? `[image: ${alt}]` : "[image]");
      }
      case "checkbox":
        return text(token.checked ? "[x] " : "[ ] ");
      default: {
        if (Array.isArray(generic.tokens) && generic.tokens.length > 0) {
          return element("span", mapTokens(generic.tokens));
        }
        const fallback = generic.text ?? generic.raw;
        return typeof fallback === "string" && fallback ? text(fallback) : null;
      }
    }
  }
  function renderSafeMarkdown(source) {
    if (typeof source !== "string" || !source.trim()) return [];
    const tokens = q.lex(source, { gfm: true });
    return mapTokens(tokens);
  }

  // src/board-ui/shared/ui/MarkdownView.tsx
  function renderNode(node, index) {
    if (node.kind === "text") return node.text;
    const children = node.children.map((child, childIndex) => renderNode(child, childIndex));
    if (node.tag === "a") {
      return /* @__PURE__ */ a3(
        "a",
        {
          href: node.href,
          title: node.title,
          target: "_blank",
          rel: "noopener noreferrer",
          children
        },
        index
      );
    }
    if (node.tag === "ol") {
      return /* @__PURE__ */ a3("ol", { start: node.start, children }, index);
    }
    const Tag = node.tag;
    return /* @__PURE__ */ a3(Tag, { children }, index);
  }
  function MarkdownView({ source }) {
    const nodes = renderSafeMarkdown(source);
    return /* @__PURE__ */ a3("div", { class: "md-doc w-full", children: nodes.map((node, index) => renderNode(node, index)) });
  }
  var SafeMarkdown = MarkdownView;

  // src/board-ui/features/artifact-preview/MarkdownArtifactView.tsx
  function MarkdownArtifactView({ artifact, revision }) {
    const [loading, setLoading] = s2(true);
    const [content, setContent] = s2("");
    const [truncated, setTruncated] = s2(false);
    const [error, setError] = s2(null);
    y2(() => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      fetchArtifactText(artifact.home, artifact.id).then((data) => {
        if (cancelled) return;
        setContent(data.content);
        setTruncated(data.truncated);
        setLoading(false);
      }).catch((errorValue) => {
        if (cancelled) return;
        setError(errorValue instanceof Error ? errorValue.message : String(errorValue));
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [artifact.home, artifact.id, artifact.updatedAt, revision]);
    if (!artifact.exists) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "Markdown \u6E90\u6587\u4EF6\u5DF2\u4E0D\u5B58\u5728\u3002" });
    if (loading) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u52A0\u8F7D Markdown\u2026" });
    if (error) return /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: error });
    return /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto px-6 py-5", children: /* @__PURE__ */ a3("div", { class: "mx-auto w-full max-w-[1040px]", children: [
      /* @__PURE__ */ a3(MarkdownView, { source: content }),
      truncated ? /* @__PURE__ */ a3("div", { class: "mt-3 text-[12px] text-muted", children: "\u5185\u5BB9\u8D85\u8FC7\u9884\u89C8\u4E0A\u9650\uFF0C\u4EC5\u5C55\u793A\u524D\u90E8\u5185\u5BB9\u3002" }) : null
    ] }) });
  }

  // src/board-ui/features/artifact-preview/UrlArtifactView.tsx
  function UrlArtifactView({
    artifact,
    onToast
  }) {
    const [copied, setCopied] = s2(false);
    const copy = async () => {
      const ok = await copyTextToClipboard(artifact.source);
      setCopied(ok);
      onToast?.(ok ? "\u5DF2\u590D\u5236\u5916\u94FE" : "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236", ok ? "ok" : "error");
    };
    return /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto p-6", children: /* @__PURE__ */ a3("div", { class: "mx-auto flex max-w-[560px] flex-col gap-4 rounded-md border border-hairline bg-subtle p-5", children: [
      /* @__PURE__ */ a3("div", { class: "flex items-center gap-2 text-[13px] font-semibold text-ink", children: [
        /* @__PURE__ */ a3(Icon, { name: "artifact", size: 15 }),
        /* @__PURE__ */ a3("span", { children: artifact.title })
      ] }),
      /* @__PURE__ */ a3("div", { class: "break-all rounded-sm border border-hairline bg-surface px-3 py-2 font-mono text-[12px] text-ink-secondary", children: artifact.source }),
      /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2", children: [
        /* @__PURE__ */ a3(
          "a",
          {
            class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`,
            href: artifact.source,
            target: "_blank",
            rel: "noopener noreferrer",
            children: [
              /* @__PURE__ */ a3(Icon, { name: "arrowUpRight", size: 13 }),
              /* @__PURE__ */ a3("span", { children: "\u5728\u65B0\u6807\u7B7E\u9875\u6253\u5F00" })
            ]
          }
        ),
        /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`, onClick: () => void copy(), children: [
          /* @__PURE__ */ a3(Icon, { name: "copy", size: 13 }),
          /* @__PURE__ */ a3("span", { children: copied ? "\u5DF2\u590D\u5236" : "\u590D\u5236\u94FE\u63A5" })
        ] })
      ] }),
      /* @__PURE__ */ a3("p", { class: "m-0 text-[12px] leading-[1.6] text-muted", children: "\u5916\u90E8\u9884\u89C8\u5730\u5740\u4EC5\u4F5C\u4E3A\u4E66\u7B7E\u5361\u7247\u4FDD\u5B58\uFF0C\u4E0D\u4F1A\u7ECF\u8FC7\u770B\u677F\u4EE3\u7406\u3002" })
    ] }) });
  }

  // src/board-ui/features/artifact-preview/FileArtifactView.tsx
  function formatBytes(value) {
    if (!Number.isFinite(value) || value < 0) return "-";
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
  }
  function FileArtifactView({
    artifact,
    revision,
    onToast
  }) {
    const [entries, setEntries] = s2(artifact.isDirectory ? null : []);
    const [error, setError] = s2(null);
    y2(() => {
      let cancelled = false;
      setError(null);
      if (!artifact.isDirectory) {
        setEntries([]);
        return () => {
          cancelled = true;
        };
      }
      setEntries(null);
      fetchArtifactEntries(artifact.home, artifact.id).then((data) => {
        if (!cancelled) setEntries(data.entries);
      }).catch((errorValue) => {
        if (cancelled) return;
        setEntries([]);
        setError(errorValue instanceof Error ? errorValue.message : String(errorValue));
      });
      return () => {
        cancelled = true;
      };
    }, [artifact.home, artifact.id, artifact.isDirectory, revision]);
    const href = artifact.sandboxPath ?? artifact.source;
    const copy = async () => {
      const absolute = new URL(href, window.location.origin).href;
      const ok = await copyTextToClipboard(absolute);
      onToast?.(ok ? "\u5DF2\u590D\u5236\u6587\u4EF6\u94FE\u63A5" : "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236", ok ? "ok" : "error");
    };
    return /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto p-6", children: /* @__PURE__ */ a3("div", { class: "mx-auto flex max-w-[680px] flex-col gap-4", children: [
      /* @__PURE__ */ a3("div", { class: "flex flex-col gap-3 rounded-md border border-hairline bg-subtle px-4 py-4", children: [
        /* @__PURE__ */ a3("div", { class: "inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink", children: [
          /* @__PURE__ */ a3(Icon, { name: "file", size: 15 }),
          /* @__PURE__ */ a3("span", { children: artifact.title })
        ] }),
        /* @__PURE__ */ a3("dl", { class: "m-0 grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12.5px] max-[820px]:grid-cols-1", children: [
          /* @__PURE__ */ a3("dt", { class: "text-muted", children: "\u7C7B\u578B" }),
          /* @__PURE__ */ a3("dd", { class: "m-0 break-all text-ink", children: [
            artifact.isDirectory ? "\u76EE\u5F55" : "\u6587\u4EF6",
            " \xB7 ",
            artifact.kind
          ] }),
          /* @__PURE__ */ a3("dt", { class: "text-muted", children: "\u5DE5\u4F5C\u533A" }),
          /* @__PURE__ */ a3("dd", { class: "m-0 break-all font-mono text-[11.5px] text-ink-secondary", children: baseName(artifact.home) }),
          /* @__PURE__ */ a3("dt", { class: "text-muted", children: "\u6E90\u8DEF\u5F84" }),
          /* @__PURE__ */ a3("dd", { class: "m-0 break-all font-mono text-[11.5px] text-ink-secondary", children: artifact.source }),
          /* @__PURE__ */ a3("dt", { class: "text-muted", children: "\u72B6\u6001" }),
          /* @__PURE__ */ a3("dd", { class: "m-0 text-ink", children: artifact.exists ? "\u53EF\u7528" : "\u6E90\u6587\u4EF6\u7F3A\u5931" })
        ] }),
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2 pt-1", children: [
          /* @__PURE__ */ a3("a", { class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`, href, target: "_blank", rel: "noopener noreferrer", children: [
            /* @__PURE__ */ a3(Icon, { name: "arrowUpRight", size: 13 }),
            /* @__PURE__ */ a3("span", { children: "\u65B0\u6807\u7B7E\u9875\u6253\u5F00" })
          ] }),
          !artifact.isDirectory ? /* @__PURE__ */ a3("a", { class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`, href, download: baseName(artifact.source), children: [
            /* @__PURE__ */ a3(Icon, { name: "file", size: 13 }),
            /* @__PURE__ */ a3("span", { children: "\u4E0B\u8F7D\u6587\u4EF6" })
          ] }) : null,
          /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`, onClick: () => void copy(), children: [
            /* @__PURE__ */ a3(Icon, { name: "copy", size: 13 }),
            /* @__PURE__ */ a3("span", { children: "\u590D\u5236\u94FE\u63A5" })
          ] })
        ] })
      ] }),
      artifact.isDirectory ? /* @__PURE__ */ a3("div", { class: "flex flex-col gap-2", children: [
        /* @__PURE__ */ a3("div", { class: "text-[12px] font-[550] text-muted", children: [
          "\u76EE\u5F55\u6587\u4EF6",
          entries ? `\uFF08${entries.length}\uFF09` : ""
        ] }),
        error ? /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE}`, children: error }) : entries === null ? /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u52A0\u8F7D\u76EE\u5F55\u2026" }) : entries.length === 0 ? /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u76EE\u5F55\u4E3A\u7A7A" }) : /* @__PURE__ */ a3("div", { class: "overflow-hidden rounded-md border border-hairline", children: entries.map((entry) => /* @__PURE__ */ a3(
          "a",
          {
            class: "flex items-center justify-between gap-3 border-b border-hairline px-3 py-2 text-[12.5px] text-ink-secondary no-underline last:border-b-0 hover:bg-hover hover:text-ink",
            href: artifactEntryUrl(artifact, entry.path),
            target: "_blank",
            rel: "noopener noreferrer",
            title: entry.path,
            children: [
              /* @__PURE__ */ a3("span", { class: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px]", children: entry.path }),
              /* @__PURE__ */ a3("span", { class: "shrink-0 font-mono text-[11px] tabular-nums text-muted", children: formatBytes(entry.size) })
            ]
          },
          entry.path
        )) })
      ] }) : null
    ] }) });
  }

  // src/board-ui/features/artifact-preview/ArtifactPreview.tsx
  function ArtifactPreview({
    artifact,
    compact = false,
    onToast
  }) {
    const [revision, setRevision] = s2(0);
    const openHref = artifactOpenHref(artifact);
    const copyLink = () => {
      const absolute = new URL(openHref, window.location.origin).href;
      void copyTextToClipboard(absolute).then((ok) => {
        onToast?.(ok ? "\u5DF2\u590D\u5236\u5236\u54C1\u94FE\u63A5" : "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236", ok ? "ok" : "error");
      });
    };
    return /* @__PURE__ */ a3("div", { class: "flex h-full min-h-0 min-w-0 flex-col bg-surface", children: [
      /* @__PURE__ */ a3("div", { class: `flex shrink-0 items-center justify-between gap-2 border-b border-hairline bg-surface ${compact ? "h-[38px] px-3" : "h-[46px] px-3.5"}`, children: [
        /* @__PURE__ */ a3("div", { class: "flex min-w-0 items-center gap-2", children: [
          /* @__PURE__ */ a3(Icon, { name: "artifact", size: 14 }),
          /* @__PURE__ */ a3("span", { class: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-ink", children: artifact.title }),
          /* @__PURE__ */ a3("span", { class: "shrink-0 rounded-[5px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[10.5px] leading-[1.4] text-muted", children: artifactKindLabel(artifact.kind) }),
          artifact.scope ? /* @__PURE__ */ a3("span", { class: "hidden shrink-0 rounded-[5px] border border-hairline bg-subtle px-1.5 py-px text-[10.5px] leading-[1.4] text-muted min-[1180px]:inline", children: artifact.scope }) : null
        ] }),
        /* @__PURE__ */ a3("div", { class: "flex shrink-0 items-center gap-1.5", children: [
          /* @__PURE__ */ a3(
            "a",
            {
              class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`,
              href: openHref,
              target: "_blank",
              rel: "noopener noreferrer",
              title: "\u5728\u65B0\u6807\u7B7E\u9875\u6253\u5F00",
              "aria-label": "\u5728\u65B0\u6807\u7B7E\u9875\u6253\u5F00",
              children: [
                /* @__PURE__ */ a3(Icon, { name: "arrowUpRight", size: 13 }),
                /* @__PURE__ */ a3("span", { class: "max-[1180px]:hidden", children: "\u65B0\u6807\u7B7E\u9875" })
              ]
            }
          ),
          /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`, onClick: copyLink, title: "\u590D\u5236\u94FE\u63A5", "aria-label": "\u590D\u5236\u94FE\u63A5", children: /* @__PURE__ */ a3(Icon, { name: "copy", size: 13 }) }),
          /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
              onClick: () => setRevision((value) => value + 1),
              title: "\u5237\u65B0\u9884\u89C8",
              "aria-label": "\u5237\u65B0\u9884\u89C8",
              children: /* @__PURE__ */ a3(Icon, { name: "refresh", size: 13 })
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ a3("div", { class: "flex min-h-0 min-w-0 flex-1 flex-col", children: artifact.kind === "html" ? /* @__PURE__ */ a3(HtmlArtifactView, { artifact, revision, compact }) : artifact.kind === "images" ? /* @__PURE__ */ a3(ImageGallery, { artifact, revision, compact }) : artifact.kind === "markdown" ? /* @__PURE__ */ a3(MarkdownArtifactView, { artifact, revision }) : artifact.kind === "url" ? /* @__PURE__ */ a3(UrlArtifactView, { artifact, onToast }) : /* @__PURE__ */ a3(FileArtifactView, { artifact, revision, onToast }) })
    ] });
  }

  // src/board-ui/widgets/inbox-workspace/AnsweredDetail.tsx
  function AnsweredDetail({
    item,
    forwardTarget,
    onForwardTargetChange,
    onDeliver,
    visibleTerminals,
    onToast
  }) {
    const fields = item.fields ?? [];
    const answers = item.answers ?? {};
    const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
    const st3 = deliveryStatus(item);
    const badgeTone = st3 === "delivery_failed" ? "danger" : "neutral";
    const dotClass = st3 === "delivery_failed" ? "danger" : st3 === "delivering" ? "working pulse" : "idle";
    const deliveryBox = st3 === "delivery_failed" ? "border-danger-border bg-danger-soft" : st3 === "delivering" ? "border-hairline bg-subtle" : "border-hairline bg-surface";
    return /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("div", { class: "grid gap-2.5 rounded-md border border-hairline bg-subtle px-4 py-[14px]", children: fields.length === 0 ? /* @__PURE__ */ a3("div", { class: "grid grid-cols-[minmax(120px,185px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] max-[820px]:grid-cols-1 max-[820px]:gap-y-[2px]", children: /* @__PURE__ */ a3("span", { class: "break-words text-ink", children: "\u65E0\u56DE\u7B54\u8BB0\u5F55" }) }) : fields.map((field) => /* @__PURE__ */ a3("div", { class: "grid grid-cols-[minmax(120px,185px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] max-[820px]:grid-cols-1 max-[820px]:gap-y-[2px]", children: [
        /* @__PURE__ */ a3("span", { class: "font-medium text-muted", children: field.label || field.name }),
        /* @__PURE__ */ a3("span", { class: "break-words text-ink", children: formatAnswerValue(answers[field.name]) })
      ] }, field.name)) }),
      /* @__PURE__ */ a3("div", { class: `flex flex-col gap-3 rounded-md border px-4 py-[14px] ${deliveryBox}`, children: [
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center justify-between gap-2", children: /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2", children: [
          /* @__PURE__ */ a3("span", { class: `${BADGE_BASE} ${BADGE_TONES[badgeTone]}`, children: [
            /* @__PURE__ */ a3(Dot, { tone: dotClass }),
            st3 === "delivery_failed" ? "\u6295\u9012\u5931\u8D25" : st3 === "delivering" ? "\u6295\u9012\u4E2D" : "\u5DF2\u9001\u8FBE"
          ] }),
          /* @__PURE__ */ a3("span", { class: "text-[12px] text-ink-secondary", children: [
            "\u76EE\u6807\u7EC8\u7AEF ",
            /* @__PURE__ */ a3("strong", { class: "font-mono tabular-nums", children: delivery.target || item.replyTo || "-" }),
            " \xB7 \u5C1D\u8BD5 ",
            delivery.attempts ?? 1,
            " \u6B21"
          ] })
        ] }) }),
        delivery.error ? /* @__PURE__ */ a3("div", { class: "flex items-start gap-[7px] text-[13px] leading-[1.5] text-danger", children: [
          /* @__PURE__ */ a3(Icon, { name: "alert", size: 14 }),
          /* @__PURE__ */ a3("span", { children: delivery.error })
        ] }) : null,
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2", children: [
          /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`, onClick: () => onDeliver(item, null), children: [
            /* @__PURE__ */ a3(Icon, { name: "refresh", size: 13 }),
            /* @__PURE__ */ a3("span", { children: "\u91CD\u8BD5\u6295\u9012" })
          ] }),
          /* @__PURE__ */ a3(
            "select",
            {
              class: "min-w-[196px] rounded-sm border border-control bg-surface px-[9px] py-[6px] text-[12.5px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus max-[820px]:w-full max-[820px]:min-w-0",
              "aria-label": "\u9009\u62E9\u8F6C\u53D1\u7EC8\u7AEF",
              value: forwardTarget,
              onChange: (event) => onForwardTargetChange(event.currentTarget.value),
              children: [
                /* @__PURE__ */ a3("option", { value: "", children: "\u9009\u62E9\u5176\u4ED6\u5B58\u6D3B\u7EC8\u7AEF\u8F6C\u53D1\u2026" }),
                visibleTerminals.filter((terminal) => terminal.state === "live" && terminal.labels.kind !== "board").map((terminal) => /* @__PURE__ */ a3("option", { value: terminal.address, children: [
                  terminal.name || terminal.address,
                  " \xB7 ",
                  terminal.address,
                  " (",
                  baseName(terminal.workspace ?? terminal.cwd),
                  ")"
                ] }, terminal.address))
              ]
            }
          ),
          /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: `${BTN_BASE} ${BTN_SM} ${st3 === "delivery_failed" ? BTN_PRIMARY : BTN_DEFAULT}`,
              onClick: () => {
                if (!forwardTarget) {
                  onToast("\u8BF7\u5148\u9009\u62E9\u4E00\u4E2A\u5B58\u6D3B\u7EC8\u7AEF\u4F5C\u4E3A\u8F6C\u53D1\u76EE\u6807", "error");
                  return;
                }
                onDeliver(item, forwardTarget);
              },
              children: [
                /* @__PURE__ */ a3(Icon, { name: "forward", size: 13 }),
                /* @__PURE__ */ a3("span", { children: "\u8F6C\u53D1\u5230\u9009\u4E2D\u7EC8\u7AEF" })
              ]
            }
          )
        ] })
      ] })
    ] });
  }

  // src/board-ui/widgets/inbox-workspace/ItemDetail.tsx
  var FILE_CHIP = "inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-[5px] font-mono text-[12px] transition-[border-color,background-color,color] duration-[140ms] ease-out";
  var FILE_CHIP_ACTIVE = "border-line-strong bg-hover text-ink";
  var FILE_CHIP_IDLE = "border-hairline bg-subtle text-ink-secondary hover:border-line-strong hover:bg-surface hover:text-ink";
  function ItemDetail({
    item,
    draft,
    errors,
    activeFileKey,
    forwardTarget,
    visibleTerminals,
    artifacts,
    onOpenFile,
    onDraftText,
    onDraftValue,
    onSubmit,
    onDeliver,
    onForwardTargetChange,
    onOpenTerminal,
    onToast
  }) {
    const key = itemKey(item);
    const itemFiles = item.files ?? [];
    const linkedArtifacts = (item.artifacts ?? []).map((id) => artifacts.find((artifact) => artifact.home === item.home && artifact.id === id)).filter((artifact) => Boolean(artifact));
    const [openArtifactKey, setOpenArtifactKey] = s2(null);
    y2(() => {
      setOpenArtifactKey(null);
    }, [item.home, item.id]);
    const activeArtifact = linkedArtifacts.find((artifact) => artifactKey(artifact) === openArtifactKey) ?? null;
    const metaParts = [
      item.id,
      baseName(item.home),
      `${item.bot ?? "-"}${item.team ? ` \xB7 ${item.team}${item.runId ? `/${item.runId.slice(0, 8)}` : ""}` : ""}`,
      relativeTime(item.createdAt)
    ];
    return /* @__PURE__ */ a3("div", { class: "mx-auto flex max-w-[650px] flex-col gap-[22px] rounded-[10px]", "data-item-key": key, children: [
      /* @__PURE__ */ a3("header", { class: "flex flex-col gap-2.5 border-b border-hairline pb-[18px]", children: [
        /* @__PURE__ */ a3("h1", { class: "m-0 text-[21px] leading-[1.32] font-[680] tracking-[-0.022em] text-ink", children: item.title }),
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[12.5px] text-muted", children: [
          /* @__PURE__ */ a3("span", { class: "inline-flex items-center gap-1.5 font-[550] text-ink-secondary", children: [
            /* @__PURE__ */ a3(Dot, { tone: itemDotClass(item) }),
            /* @__PURE__ */ a3("span", { children: itemStatusText(item) })
          ] }),
          /* @__PURE__ */ a3("span", { class: "text-line-strong", "aria-hidden": "true", children: "\xB7" }),
          /* @__PURE__ */ a3("span", { class: "text-muted", children: metaParts.join(" \xB7 ") }),
          item.replyTo ? /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: "inline-flex cursor-pointer items-center gap-[5px] rounded-[5px] border border-hairline bg-subtle px-[7px] py-[2px] font-mono text-[11.5px] tabular-nums text-ink-secondary transition-[border-color,color,background-color] duration-[140ms] ease-out hover:border-line-strong hover:bg-surface hover:text-ink",
              title: "\u68C0\u89C6\u53D1\u8D77\u7EC8\u7AEF",
              onClick: () => onOpenTerminal(item.replyTo),
              children: [
                /* @__PURE__ */ a3(Icon, { name: "terminal", size: 12 }),
                /* @__PURE__ */ a3("span", { children: item.replyTo })
              ]
            }
          ) : null
        ] })
      ] }),
      item.summary ? /* @__PURE__ */ a3("p", { class: "m-0 max-w-[66ch] text-[14px] leading-[1.7] text-ink-secondary", children: item.summary }) : null,
      linkedArtifacts.length ? /* @__PURE__ */ a3("div", { class: "flex flex-col gap-2", "aria-label": "\u5173\u8054\u5236\u54C1", children: [
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2", children: linkedArtifacts.map((artifact) => {
          const linkedKey = artifactKey(artifact);
          const active = activeArtifact !== null && artifactKey(activeArtifact) === linkedKey;
          return /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: `${FILE_CHIP} ${active ? FILE_CHIP_ACTIVE : FILE_CHIP_IDLE}`,
              title: "\u70B9\u51FB\u5C55\u5F00\u6216\u6536\u8D77\u5236\u54C1\u5185\u8054\u9884\u89C8",
              onClick: () => setOpenArtifactKey(active ? null : linkedKey),
              children: [
                /* @__PURE__ */ a3(Icon, { name: "artifact", size: 13 }),
                /* @__PURE__ */ a3("span", { children: artifact.title }),
                /* @__PURE__ */ a3("span", { class: "text-[10.5px] text-muted", children: artifactKindLabel(artifact.kind) })
              ]
            },
            linkedKey
          );
        }) }),
        activeArtifact ? /* @__PURE__ */ a3("div", { class: "h-[420px] min-h-[280px] overflow-hidden rounded-md border border-hairline bg-surface", children: /* @__PURE__ */ a3(ArtifactPreview, { artifact: activeArtifact, compact: true, onToast }) }) : null
      ] }) : null,
      itemFiles.length ? /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2", "aria-label": "\u5173\u8054\u53EA\u8BFB\u6587\u6863", children: itemFiles.map((path) => {
        const fileKey = `${key}|${path}`;
        const active = activeFileKey === fileKey;
        return /* @__PURE__ */ a3(
          "button",
          {
            type: "button",
            class: `${FILE_CHIP} ${active ? FILE_CHIP_ACTIVE : FILE_CHIP_IDLE}`,
            title: "\u70B9\u51FB\u5C55\u5F00\u53EA\u8BFB\u6587\u6863\u5BF9\u7167",
            onClick: () => onOpenFile(item, path),
            children: [
              /* @__PURE__ */ a3(Icon, { name: "file", size: 13 }),
              /* @__PURE__ */ a3("span", { children: baseName(path) })
            ]
          },
          path
        );
      }) }) : null,
      item.status === "open" ? /* @__PURE__ */ a3(
        AskForm,
        {
          item,
          draft,
          errors,
          onTextChange: (fieldName, value) => onDraftText(key, fieldName, value),
          onValueChange: (fieldName, value) => onDraftValue(key, fieldName, value),
          onSubmit: () => onSubmit(item),
          onOpenTerminal
        }
      ) : /* @__PURE__ */ a3(
        AnsweredDetail,
        {
          item,
          forwardTarget,
          onForwardTargetChange: (target) => onForwardTargetChange(key, target),
          onDeliver,
          visibleTerminals,
          onToast
        }
      )
    ] });
  }

  // src/board-ui/widgets/inbox-workspace/FileSplitPane.tsx
  function FileSplitPane({ file, onClose }) {
    return /* @__PURE__ */ a3("aside", { class: "flex min-h-0 flex-col border-l border-hairline bg-pane max-[1180px]:border-l-0 max-[1180px]:border-t max-[1180px]:border-hairline", "aria-label": "\u53EA\u8BFB\u6587\u6863\u5BF9\u7167", children: [
      /* @__PURE__ */ a3("div", { class: "flex h-[46px] shrink-0 items-center justify-between gap-2.5 border-b border-hairline bg-surface px-[18px]", children: [
        /* @__PURE__ */ a3("div", { class: "inline-flex min-w-0 items-center gap-[7px] text-[12.5px] font-semibold text-ink", children: [
          /* @__PURE__ */ a3(Icon, { name: "file", size: 14 }),
          /* @__PURE__ */ a3("span", { class: "font-mono tabular-nums", children: file.name })
        ] }),
        /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`, "aria-label": "\u5173\u95ED\u6587\u6863\u5BF9\u7167", onClick: onClose, children: /* @__PURE__ */ a3(Icon, { name: "close", size: 14 }) })
      ] }),
      /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16 [&_.md-doc]:max-w-none", children: file.loading ? /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u52A0\u8F7D\u53EA\u8BFB\u6587\u6863\u2026" }) : file.error ? /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: file.error }) : /* @__PURE__ */ a3(MarkdownView, { source: file.content }) })
    ] });
  }

  // src/board-ui/widgets/inbox-workspace/InboxWorkspace.tsx
  function InboxWorkspace({
    listHeading,
    listItems,
    artifacts,
    selected,
    selectedKey,
    anchorId,
    splitFile,
    drafts,
    errors,
    forwardTargets,
    visibleTerminals,
    onSelectItem,
    onCloseFile,
    onOpenFile,
    onDraftText,
    onDraftValue,
    onSubmit,
    onDeliver,
    onForwardTargetChange,
    onOpenTerminal,
    onToast
  }) {
    const selectedKeyActual = selected ? `${selected.home}|${selected.id}` : null;
    const focusWrap = splitFile ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)] overflow-hidden bg-canvas max-[1180px]:grid-cols-[minmax(0,1fr)]" : "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-hidden bg-canvas";
    return /* @__PURE__ */ a3("div", { class: "grid min-h-0 flex-1 grid-cols-[296px_minmax(0,1fr)] max-[1180px]:grid-cols-[256px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)]", children: [
      /* @__PURE__ */ a3(
        TriageList,
        {
          heading: listHeading,
          items: listItems,
          selectedKey: selectedKeyActual,
          anchorId,
          onSelect: onSelectItem
        }
      ),
      /* @__PURE__ */ a3("div", { class: focusWrap, children: [
        /* @__PURE__ */ a3("section", { class: "overflow-y-auto px-11 pt-9 pb-20 max-[1180px]:px-7 max-[1180px]:pt-7 max-[1180px]:pb-[72px] max-[820px]:px-4 max-[820px]:pt-5 max-[820px]:pb-[76px]", "aria-label": "\u95EE\u9898\u8BE6\u60C5\u4E0E\u8868\u5355", children: selected ? /* @__PURE__ */ a3(
          ItemDetail,
          {
            item: selected,
            draft: drafts(`${selected.home}|${selected.id}`),
            errors: errors(`${selected.home}|${selected.id}`),
            activeFileKey: splitFile ? splitFile.key : null,
            forwardTarget: forwardTargets[`${selected.home}|${selected.id}`] ?? "",
            visibleTerminals,
            artifacts,
            onOpenFile,
            onDraftText,
            onDraftValue,
            onSubmit,
            onDeliver,
            onForwardTargetChange,
            onOpenTerminal,
            onToast
          }
        ) : /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u9009\u62E9\u5DE6\u4FA7\u6761\u76EE\u67E5\u770B\u8BE6\u60C5\u5E76\u586B\u5199\u51B3\u7B56\u3002" }) }),
        splitFile ? /* @__PURE__ */ a3(FileSplitPane, { file: splitFile, onClose: onCloseFile }) : null
      ] })
    ] });
  }

  // src/board-ui/widgets/artifacts-workspace/ArtifactsWorkspace.tsx
  function ArtifactsWorkspace({
    artifacts,
    selectedWorkspace,
    workspaces,
    selectedArtifactKey,
    onSelectArtifact,
    onSelectWorkspace,
    onRemoveArtifact,
    onToast
  }) {
    const [query, setQuery] = s2("");
    const [scope, setScope] = s2("all");
    const [pendingDelete, setPendingDelete] = s2(null);
    const scopes = artifactScopes(artifacts);
    const filtered = filterArtifacts(artifacts, { workspace: selectedWorkspace, scope, query });
    const selected = filtered.find((item) => artifactKey(item) === selectedArtifactKey) ?? null;
    return /* @__PURE__ */ a3("div", { class: "grid min-h-0 flex-1 grid-cols-[296px_minmax(0,1fr)] max-[1180px]:grid-cols-[256px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)]", children: [
      /* @__PURE__ */ a3("section", { class: "flex min-h-0 flex-col border-r border-hairline bg-canvas-soft max-[820px]:max-h-[300px] max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline", "aria-label": "\u5236\u54C1\u5217\u8868", children: [
        /* @__PURE__ */ a3("div", { class: "flex shrink-0 flex-col gap-2 border-b border-hairline px-3 py-3", children: [
          /* @__PURE__ */ a3("div", { class: "flex items-center justify-between gap-2", children: [
            /* @__PURE__ */ a3("span", { class: "text-[12px] font-[550] text-muted", children: "\u5236\u54C1" }),
            /* @__PURE__ */ a3("span", { class: "font-mono text-[11.5px] tabular-nums text-muted", children: [
              filtered.length,
              "/",
              artifacts.length
            ] })
          ] }),
          /* @__PURE__ */ a3(
            "input",
            {
              type: "search",
              value: query,
              placeholder: "\u641C\u7D22\u6807\u9898\u3001ID\u3001\u4F5C\u7528\u57DF\u2026",
              "aria-label": "\u641C\u7D22\u5236\u54C1",
              class: "w-full rounded-sm border border-control bg-surface px-2.5 py-1.5 text-[12.5px] text-ink placeholder:text-muted focus:border-focus focus:outline-none",
              onInput: (event) => setQuery(event.currentTarget.value)
            }
          ),
          /* @__PURE__ */ a3("div", { class: "grid grid-cols-2 gap-1.5", children: [
            /* @__PURE__ */ a3(
              "select",
              {
                class: "min-w-0 rounded-sm border border-control bg-surface px-2 py-1.5 text-[12px] text-ink focus:border-focus focus:outline-none",
                "aria-label": "\u6309\u5DE5\u4F5C\u533A\u8FC7\u6EE4\u5236\u54C1",
                value: selectedWorkspace,
                onChange: (event) => onSelectWorkspace(event.currentTarget.value),
                children: [
                  /* @__PURE__ */ a3("option", { value: "all", children: "\u5168\u90E8\u5DE5\u4F5C\u533A" }),
                  workspaces.map((workspace) => /* @__PURE__ */ a3("option", { value: workspace, children: baseName(workspace) }, workspace))
                ]
              }
            ),
            /* @__PURE__ */ a3(
              "select",
              {
                class: "min-w-0 rounded-sm border border-control bg-surface px-2 py-1.5 text-[12px] text-ink focus:border-focus focus:outline-none",
                "aria-label": "\u6309\u4F5C\u7528\u57DF\u8FC7\u6EE4\u5236\u54C1",
                value: scope,
                onChange: (event) => setScope(event.currentTarget.value),
                children: [
                  /* @__PURE__ */ a3("option", { value: "all", children: "\u5168\u90E8\u4F5C\u7528\u57DF" }),
                  scopes.map((item) => /* @__PURE__ */ a3("option", { value: item, children: item }, item))
                ]
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto pb-16", children: filtered.length === 0 ? /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: artifacts.length ? "\u6CA1\u6709\u5339\u914D\u7684\u5236\u54C1" : "\u5C1A\u672A\u767B\u8BB0\u5236\u54C1\u3002\u4F7F\u7528 bots artifact add \u6DFB\u52A0\u672C\u5730\u539F\u578B\u3001\u56FE\u7247\u3001Markdown \u6216\u5916\u94FE\u3002" }) : filtered.map((artifact) => {
          const key = artifactKey(artifact);
          const active = selected ? artifactKey(selected) === key : false;
          const deleting = pendingDelete === key;
          return /* @__PURE__ */ a3(
            "div",
            {
              "data-artifact-key": key,
              class: `flex items-start gap-1 border-b border-hairline transition-colors duration-[120ms] ease-out ${active ? "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]" : "bg-transparent hover:bg-hover"}`,
              children: [
                /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: "min-w-0 flex-1 cursor-pointer border-0 bg-transparent px-3 py-3 text-left",
                    onClick: () => {
                      setPendingDelete(null);
                      onSelectArtifact(artifact);
                    },
                    children: [
                      /* @__PURE__ */ a3("div", { class: "flex min-w-0 items-center gap-1.5", children: [
                        /* @__PURE__ */ a3(Icon, { name: "artifact", size: 13 }),
                        /* @__PURE__ */ a3("span", { class: `min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] text-ink ${active ? "font-semibold" : "font-[550]"}`, children: artifact.title })
                      ] }),
                      /* @__PURE__ */ a3("div", { class: "mt-1.5 flex flex-wrap items-center gap-1.5", children: [
                        /* @__PURE__ */ a3("span", { class: `${CHIP_BASE} font-mono text-[10.5px]`, children: artifactKindLabel(artifact.kind) }),
                        artifact.scope ? /* @__PURE__ */ a3("span", { class: `${CHIP_BASE} text-[10.5px]`, children: artifact.scope }) : null,
                        !artifact.exists ? /* @__PURE__ */ a3("span", { class: `${CHIP_BASE} text-[10.5px] text-muted`, children: "\u6E90\u7F3A\u5931" }) : null
                      ] }),
                      /* @__PURE__ */ a3("div", { class: "mt-1.5 flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-muted", children: [
                        /* @__PURE__ */ a3("span", { class: "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap", children: [
                          baseName(artifact.home),
                          " \xB7 ",
                          artifact.id
                        ] }),
                        /* @__PURE__ */ a3("span", { class: "shrink-0", children: relativeTime(artifact.updatedAt) })
                      ] })
                    ]
                  }
                ),
                /* @__PURE__ */ a3("div", { class: "flex shrink-0 items-center gap-1 pt-2.5 pr-2", children: deleting ? /* @__PURE__ */ a3($, { children: [
                  /* @__PURE__ */ a3(
                    "button",
                    {
                      type: "button",
                      class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
                      onClick: () => {
                        setPendingDelete(null);
                        onRemoveArtifact(artifact);
                      },
                      children: "\u786E\u8BA4"
                    }
                  ),
                  /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`, onClick: () => setPendingDelete(null), children: "\u53D6\u6D88" })
                ] }) : /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: `${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`,
                    title: "\u5220\u9664\u767B\u8BB0\uFF08\u4FDD\u7559\u6E90\u6587\u4EF6\uFF09",
                    "aria-label": `\u5220\u9664\u5236\u54C1 ${artifact.id}`,
                    onClick: () => setPendingDelete(key),
                    children: /* @__PURE__ */ a3(Icon, { name: "trash", size: 13 })
                  }
                ) })
              ]
            },
            key
          );
        }) })
      ] }),
      /* @__PURE__ */ a3("section", { class: "flex min-h-0 min-w-0 flex-col bg-canvas", "aria-label": "\u5236\u54C1\u9884\u89C8", children: selected ? /* @__PURE__ */ a3(ArtifactPreview, { artifact: selected, onToast }) : /* @__PURE__ */ a3("div", { class: `${EMPTY_STATE} m-4`, children: "\u9009\u62E9\u5DE6\u4FA7\u5236\u54C1\u67E5\u770B\u6C99\u7BB1\u539F\u578B\u3001\u622A\u56FE\u753B\u5ECA\u3001Markdown \u62A5\u544A\u6216\u5916\u94FE\u5361\u7247\u3002" }) })
    ] });
  }

  // src/board/shared/terminal-tree.ts
  var GROUP_PRIORITY = {
    needs_attention: 0,
    working: 1,
    idle: 2,
    finished: 3
  };
  function compareTerminals(a7, b2) {
    const groupDelta = (GROUP_PRIORITY[a7.group] ?? 99) - (GROUP_PRIORITY[b2.group] ?? 99);
    if (groupDelta !== 0) return groupDelta;
    if (a7.address !== b2.address) return a7.address < b2.address ? -1 : 1;
    const aName = a7.name ?? "";
    const bName = b2.name ?? "";
    if (aName !== bName) return aName < bName ? -1 : 1;
    return 0;
  }
  function sortRows(rows) {
    rows.sort((a7, b2) => compareTerminals(a7.terminal, b2.terminal));
    for (const row of rows) {
      if (row.children.length > 1) sortRows(row.children);
    }
  }
  function subtreeFinishedOnly(row) {
    if (row.terminal.state !== "finished") return false;
    return row.children.every((child) => subtreeFinishedOnly(child));
  }
  function countTreeNodes(row) {
    let total = 1;
    for (const child of row.children) total += countTreeNodes(child);
    return total;
  }
  function buildTerminalForest(terminals) {
    const byAddress = /* @__PURE__ */ new Map();
    for (const terminal of terminals) {
      if (!byAddress.has(terminal.address)) byAddress.set(terminal.address, terminal);
    }
    const addresses = [...byAddress.keys()].sort((a7, b2) => a7 < b2 ? -1 : a7 > b2 ? 1 : 0);
    const effectiveParent = /* @__PURE__ */ new Map();
    for (const address of addresses) {
      const candidate = byAddress.get(address)?.parent ?? null;
      effectiveParent.set(address, candidate !== null && candidate !== address && byAddress.has(candidate) ? candidate : null);
    }
    const visitState = /* @__PURE__ */ new Map();
    for (const address of addresses) {
      if (visitState.get(address) === 2) continue;
      const path = [];
      let current = address;
      while (current !== null) {
        const state = visitState.get(current);
        if (state === 2) break;
        if (state === 1) {
          const closing = path[path.length - 1];
          if (closing !== void 0) effectiveParent.set(closing, null);
          break;
        }
        visitState.set(current, 1);
        path.push(current);
        current = effectiveParent.get(current) ?? null;
      }
      for (const node of path) visitState.set(node, 2);
    }
    const rows = /* @__PURE__ */ new Map();
    for (const address of addresses) {
      rows.set(address, { terminal: byAddress.get(address), children: [] });
    }
    const roots = [];
    for (const address of addresses) {
      const row = rows.get(address);
      if (!row) continue;
      const parent = effectiveParent.get(address) ?? null;
      if (parent === null) {
        roots.push(row);
      } else {
        rows.get(parent)?.children.push(row);
      }
    }
    sortRows(roots);
    const active = [];
    const finished = [];
    for (const node of roots) {
      const finishedOnly = subtreeFinishedOnly(node);
      (finishedOnly ? finished : active).push({ node, finishedOnly });
    }
    return { active, finished };
  }

  // src/board-ui/widgets/terminal-kanban/TerminalTreeView.tsx
  var PANEL = "min-w-0 overflow-hidden rounded-lg border border-hairline bg-surface shadow-card";
  var TREE_BODY = "min-w-0 overflow-x-hidden px-2.5 pt-2 pb-2.5";
  var CHEVRON = "inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent p-0 text-muted hover:bg-inset hover:text-ink";
  var NESTED_ROW_CONNECTOR = "before:pointer-events-none before:absolute before:top-1/2 before:-left-[14px] before:w-[14px] before:border-t before:border-hairline before:content-['']";
  var NESTED_ITEM_MASK = "last:after:pointer-events-none last:after:absolute last:after:top-1/2 last:after:bottom-0 last:after:-left-[14px] last:after:w-px last:after:bg-surface last:after:content-['']";
  function TerminalTreeView({
    visibleTerminals,
    selectedTerminalId,
    linkedAskFor,
    collapsedTreeIds,
    onToggleTree,
    finishedExpanded,
    onToggleFinished,
    onOpenTerminal,
    onJumpItem
  }) {
    const forest = buildTerminalForest(visibleTerminals);
    const activeCount = forest.active.reduce((sum, root2) => sum + countTreeNodes(root2.node), 0);
    const finishedCount = forest.finished.reduce((sum, root2) => sum + countTreeNodes(root2.node), 0);
    if (!activeCount && !finishedCount) {
      return /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u5F53\u524D\u7B5B\u9009\u6761\u4EF6\u4E0B\u6682\u65E0\u8FD0\u884C\u7EC8\u7AEF\u3002\u53EF\u5C1D\u8BD5\u5F00\u542F\u201C\u5168\u90E8 hc\u201D\u3002" });
    }
    return /* @__PURE__ */ a3("div", { class: "flex min-w-0 flex-col gap-[14px]", children: [
      forest.active.length ? /* @__PURE__ */ a3("section", { class: PANEL, "aria-label": "\u6D3B\u8DC3\u7EC8\u7AEF\u5C42\u7EA7", children: [
        /* @__PURE__ */ a3("div", { class: "flex items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-[14px] py-2.5", children: [
          /* @__PURE__ */ a3("span", { class: "inline-flex items-center gap-2 text-[13px] font-semibold text-ink-secondary", children: [
            /* @__PURE__ */ a3(Icon, { name: "branch", size: 14 }),
            /* @__PURE__ */ a3("span", { children: "\u6D3B\u8DC3\u5C42\u7EA7" })
          ] }),
          /* @__PURE__ */ a3("span", { class: `${CHIP_BASE} tabular-nums`, children: [
            activeCount,
            " \u7EC8\u7AEF"
          ] })
        ] }),
        /* @__PURE__ */ a3("div", { class: TREE_BODY, children: /* @__PURE__ */ a3(
          TreeRows,
          {
            rows: forest.active.map((root2) => root2.node),
            selectedTerminalId,
            linkedAskFor,
            collapsedTreeIds,
            onToggleTree,
            onOpenTerminal,
            onJumpItem
          }
        ) })
      ] }) : /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u6682\u65E0\u6D3B\u8DC3\u7EC8\u7AEF\u3002" }),
      forest.finished.length ? /* @__PURE__ */ a3("section", { class: PANEL, "aria-label": "\u5DF2\u7ED3\u675F\u5386\u53F2\u7EC8\u7AEF", children: [
        /* @__PURE__ */ a3(
          "button",
          {
            type: "button",
            class: "flex w-full cursor-pointer items-center gap-2 border-0 bg-subtle px-[14px] py-2.5 text-left text-[12.5px] font-semibold text-ink-secondary transition-colors duration-[140ms] ease-out hover:bg-hover",
            "aria-expanded": finishedExpanded,
            onClick: onToggleFinished,
            children: [
              /* @__PURE__ */ a3("span", { class: CHEVRON, "aria-hidden": "true", children: /* @__PURE__ */ a3(Icon, { name: "chevronDown", size: 12, class: finishedExpanded ? "rotate-0" : "-rotate-90" }) }),
              /* @__PURE__ */ a3("span", { class: "min-w-0 flex-1", children: [
                "\u5DF2\u7ED3\u675F\u5386\u53F2\u7EC8\u7AEF (",
                finishedCount,
                ")"
              ] }),
              /* @__PURE__ */ a3("span", { class: "text-[11.5px] font-medium text-muted", children: finishedExpanded ? "\u6536\u8D77" : "\u5C55\u5F00" })
            ]
          }
        ),
        finishedExpanded ? /* @__PURE__ */ a3("div", { class: `${TREE_BODY} border-t border-hairline`, children: /* @__PURE__ */ a3(
          TreeRows,
          {
            rows: forest.finished.map((root2) => root2.node),
            selectedTerminalId,
            linkedAskFor,
            collapsedTreeIds,
            onToggleTree,
            onOpenTerminal,
            onJumpItem
          }
        ) }) : null
      ] }) : null
    ] });
  }
  function TreeRows({
    rows,
    nested = false,
    selectedTerminalId,
    linkedAskFor,
    collapsedTreeIds,
    onToggleTree,
    onOpenTerminal,
    onJumpItem
  }) {
    const listClass = nested ? "m-0 ml-[17px] min-w-0 list-none border-l border-hairline p-0 pl-[14px]" : "m-0 min-w-0 list-none p-0";
    return /* @__PURE__ */ a3("ul", { class: listClass, children: rows.map((row) => {
      const terminal = row.terminal;
      const hasChildren = row.children.length > 0;
      const collapsed = collapsedTreeIds.has(terminal.address);
      const linkedAskId = linkedAskFor(terminal);
      const label = terminal.name || terminal.address;
      const meta = terminalTreeMeta(terminal);
      const selected = selectedTerminalId === terminal.address;
      const attention = terminal.group === "needs_attention";
      const rowTone = selected ? "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]" : attention ? "bg-[color-mix(in_srgb,var(--color-attention-soft)_55%,transparent)]" : "hover:bg-hover";
      return /* @__PURE__ */ a3("li", { class: `relative min-w-0${nested ? ` ${NESTED_ITEM_MASK}` : ""}`, children: [
        /* @__PURE__ */ a3("div", { class: `relative flex min-w-0 items-center gap-[2px] rounded-sm transition-colors duration-[120ms] ease-out ${rowTone}${nested ? ` ${NESTED_ROW_CONNECTOR}` : ""}`, children: [
          hasChildren ? /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: CHEVRON,
              "aria-expanded": !collapsed,
              "aria-label": `${collapsed ? "\u5C55\u5F00" : "\u6298\u53E0"} ${label}`,
              onClick: (event) => {
                event.stopPropagation();
                onToggleTree(terminal.address);
              },
              children: /* @__PURE__ */ a3(Icon, { name: "chevronDown", size: 12, class: `transition-transform duration-[140ms] ease-out ${collapsed ? "-rotate-90" : "rotate-0"}` })
            }
          ) : /* @__PURE__ */ a3("span", { class: "inline-block h-5 w-5 shrink-0", "aria-hidden": "true" }),
          /* @__PURE__ */ a3(
            "div",
            {
              class: "flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-[7px] pr-2.5 pl-[2px] text-left",
              role: "button",
              tabIndex: 0,
              "aria-label": `\u67E5\u770B\u7EC8\u7AEF ${label}`,
              onClick: () => onOpenTerminal(terminal.address),
              onKeyDown: (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onOpenTerminal(terminal.address);
                }
              },
              children: [
                /* @__PURE__ */ a3(Dot, { tone: terminal.group === "working" ? "working pulse" : terminal.group }),
                /* @__PURE__ */ a3("span", { class: "max-w-[36%] min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-ink", children: label }),
                /* @__PURE__ */ a3("span", { class: "shrink-0 rounded-[4px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[11.5px] tabular-nums text-muted", children: terminal.address }),
                /* @__PURE__ */ a3("span", { class: "min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[12px] text-muted", children: meta }),
                linkedAskId ? /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: "inline-flex shrink-0 cursor-pointer items-center gap-[5px] rounded-[5px] border-0 bg-attention-soft px-[7px] py-[2px] text-[11.5px] font-[550] text-attention transition-colors duration-[140ms] ease-out hover:bg-[color-mix(in_srgb,var(--color-attention-soft)_75%,var(--color-attention-border))]",
                    onClick: (event) => {
                      event.stopPropagation();
                      onJumpItem(linkedAskId);
                    },
                    children: [
                      /* @__PURE__ */ a3(Icon, { name: "inbox", size: 12 }),
                      /* @__PURE__ */ a3("span", { children: [
                        "\u5F85\u51B3 \xB7 ",
                        linkedAskId
                      ] }),
                      /* @__PURE__ */ a3(Icon, { name: "arrowUpRight", size: 11 })
                    ]
                  }
                ) : null
              ]
            }
          )
        ] }),
        hasChildren && !collapsed ? /* @__PURE__ */ a3(
          TreeRows,
          {
            rows: row.children,
            nested: true,
            selectedTerminalId,
            linkedAskFor,
            collapsedTreeIds,
            onToggleTree,
            onOpenTerminal,
            onJumpItem
          }
        ) : null
      ] }, terminal.address);
    }) });
  }

  // src/board-ui/entities/terminal/ui.tsx
  var CARD_BASE = "relative flex w-full cursor-pointer flex-col gap-1.5 rounded-md border bg-surface px-[14px] py-3 text-left shadow-card transition-[border-color,background-color,box-shadow] duration-[140ms] ease-out";
  var CARD_SELECTED = "border-ink-secondary shadow-[0_0_0_2.5px_var(--color-focus-ring)]";
  var CARD_ATTENTION = "border-attention-border hover:shadow-[0_2px_8px_rgba(17,22,31,0.05)]";
  var CARD_IDLE = "border-hairline hover:border-line-strong hover:shadow-[0_2px_8px_rgba(17,22,31,0.05)]";
  function TerminalCard({
    terminal,
    linkedAskId,
    selected,
    onOpen,
    onJumpAsk
  }) {
    const metaParts = terminalCardMeta(terminal);
    const cardTone = selected ? CARD_SELECTED : terminal.group === "needs_attention" ? CARD_ATTENTION : CARD_IDLE;
    return /* @__PURE__ */ a3(
      "div",
      {
        class: `${CARD_BASE} ${cardTone}`,
        tabIndex: 0,
        role: "button",
        "aria-label": `\u67E5\u770B\u7EC8\u7AEF ${terminal.name || terminal.address}`,
        onClick: onOpen,
        onKeyDown: (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        },
        children: [
          /* @__PURE__ */ a3("div", { class: "flex items-center justify-between gap-2", children: [
            /* @__PURE__ */ a3("div", { class: "flex min-w-0 items-center gap-2", children: [
              /* @__PURE__ */ a3(Dot, { tone: terminal.group === "working" ? "working pulse" : terminal.group }),
              /* @__PURE__ */ a3("span", { class: "overflow-hidden text-ellipsis whitespace-nowrap text-[13px] leading-[1.35] font-semibold text-ink", children: terminal.name || terminal.address })
            ] }),
            /* @__PURE__ */ a3("span", { class: "shrink-0 font-mono text-[11.5px] tabular-nums text-muted", children: terminal.address })
          ] }),
          /* @__PURE__ */ a3("div", { class: "flex items-center justify-between gap-2 text-[12px] text-muted", children: [
            /* @__PURE__ */ a3("span", { class: "overflow-hidden text-ellipsis whitespace-nowrap", children: metaParts.join(" \xB7 ") }),
            /* @__PURE__ */ a3("span", { class: "shrink-0 text-[11.5px] tabular-nums text-muted", children: [
              terminal.status ?? terminal.state,
              terminal.turn !== null ? ` \xB7 T${terminal.turn}` : ""
            ] })
          ] }),
          linkedAskId ? /* @__PURE__ */ a3(
            "button",
            {
              type: "button",
              class: "mt-[2px] inline-flex w-fit cursor-pointer items-center gap-[5px] rounded-[5px] border-0 bg-attention-soft px-2 py-[3px] text-[11.5px] font-[550] text-attention transition-colors duration-[140ms] ease-out hover:bg-[color-mix(in_srgb,var(--color-attention-soft)_75%,var(--color-attention-border))]",
              onClick: (event) => {
                event.stopPropagation();
                onJumpAsk(linkedAskId);
              },
              children: [
                /* @__PURE__ */ a3(Icon, { name: "inbox", size: 12 }),
                /* @__PURE__ */ a3("span", { children: [
                  "\u5F85\u51B3 \xB7 ",
                  linkedAskId
                ] }),
                /* @__PURE__ */ a3(Icon, { name: "arrowUpRight", size: 11 })
              ]
            }
          ) : null
        ]
      }
    );
  }

  // src/board-ui/widgets/terminal-kanban/TerminalColumnsView.tsx
  function TerminalColumnsView({
    visibleTerminals,
    terminalsAvailable,
    selectedTerminalId,
    linkedAskFor,
    onOpenTerminal,
    onJumpItem
  }) {
    return /* @__PURE__ */ a3("div", { class: "grid grid-cols-4 items-start gap-[14px] max-[1180px]:grid-cols-2 max-[820px]:grid-cols-1", children: TERMINAL_GROUPS.map((group) => {
      const list = visibleTerminals.filter((terminal) => terminal.group === group.key);
      const colTone = group.key === "needs_attention" && list.length ? "border-attention-border bg-[color-mix(in_srgb,var(--color-attention-soft)_45%,var(--color-subtle))]" : "border-hairline bg-subtle";
      return /* @__PURE__ */ a3("section", { class: `flex min-h-[160px] flex-col gap-2.5 rounded-lg border p-3 ${colTone}`, children: [
        /* @__PURE__ */ a3("header", { class: "flex items-center justify-between gap-2 px-[3px] pt-[2px] pb-1", children: [
          /* @__PURE__ */ a3("span", { class: "inline-flex items-center gap-[7px] text-[12.5px] font-semibold text-ink-secondary", children: [
            /* @__PURE__ */ a3(Dot, { tone: group.key }),
            group.label
          ] }),
          /* @__PURE__ */ a3("span", { class: "font-mono text-[11.5px] tabular-nums text-muted", children: list.length })
        ] }),
        /* @__PURE__ */ a3("div", { class: "flex flex-col gap-[9px]", children: list.length ? list.map((terminal) => /* @__PURE__ */ a3(
          TerminalCard,
          {
            terminal,
            linkedAskId: linkedAskFor(terminal),
            selected: selectedTerminalId === terminal.address,
            onOpen: () => onOpenTerminal(terminal.address),
            onJumpAsk: onJumpItem
          },
          terminal.address
        )) : /* @__PURE__ */ a3("div", { class: EMPTY_STATE_COMPACT, children: terminalsAvailable ? `\u6682\u65E0 ${group.zh} \u7EC8\u7AEF` : "hc \u4E0D\u53EF\u7528\u6216\u6682\u65E0\u7EC8\u7AEF" }) })
      ] }, group.key);
    }) });
  }

  // src/board-ui/widgets/terminal-kanban/TerminalRunsView.tsx
  function TerminalRunsView({
    visibleTerminals,
    selectedTerminalId,
    linkedAskFor,
    onOpenTerminal,
    onJumpItem
  }) {
    const buckets = /* @__PURE__ */ new Map();
    for (const terminal of visibleTerminals) {
      const key = terminal.labels.team ? `${terminal.labels.team}${terminal.labels.run ? ` \xB7 ${terminal.labels.run}` : ""}` : terminal.workspaceMatch ? `\u72EC\u7ACB\u4F1A\u8BDD \xB7 ${baseName(terminal.workspace ?? terminal.cwd)}` : "\u672C\u673A\u5916\u90E8 hc \u7EC8\u7AEF";
      const list = buckets.get(key) ?? [];
      list.push(terminal);
      buckets.set(key, list);
    }
    if (!buckets.size) return /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u5F53\u524D\u7B5B\u9009\u6761\u4EF6\u4E0B\u6682\u65E0\u8FD0\u884C\u7EC8\u7AEF\u3002\u53EF\u5C1D\u8BD5\u5F00\u542F\u201C\u5168\u90E8 hc\u201D\u3002" });
    return /* @__PURE__ */ a3("div", { class: "flex flex-col gap-[14px]", children: [...buckets.entries()].map(([key, list]) => {
      const attention = list.filter((entry) => entry.group === "needs_attention").length;
      const working = list.filter((entry) => entry.group === "working").length;
      return /* @__PURE__ */ a3("section", { class: "overflow-hidden rounded-lg border border-hairline bg-surface", children: [
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-[14px] py-2.5", children: [
          /* @__PURE__ */ a3("div", { class: "flex items-center gap-2 text-[13px] font-semibold", children: [
            /* @__PURE__ */ a3(Icon, { name: "branch", size: 14 }),
            /* @__PURE__ */ a3("span", { children: key })
          ] }),
          /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-2", children: [
            attention ? /* @__PURE__ */ a3("span", { class: `${BADGE_BASE} ${BADGE_TONES.attention}`, children: [
              attention,
              " \u9700\u5173\u6CE8"
            ] }) : null,
            working ? /* @__PURE__ */ a3("span", { class: `${BADGE_BASE} ${BADGE_TONES.neutral}`, children: [
              working,
              " \u8FD0\u884C\u4E2D"
            ] }) : null,
            /* @__PURE__ */ a3("span", { class: `${CHIP_BASE} tabular-nums`, children: [
              list.length,
              " \u7EC8\u7AEF"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ a3("div", { class: "grid grid-cols-[repeat(auto-fill,minmax(268px,1fr))] gap-2.5 p-3", children: list.map((terminal) => /* @__PURE__ */ a3(
          TerminalCard,
          {
            terminal,
            linkedAskId: linkedAskFor(terminal),
            selected: selectedTerminalId === terminal.address,
            onOpen: () => onOpenTerminal(terminal.address),
            onJumpAsk: onJumpItem
          },
          terminal.address
        )) })
      ] }, key);
    }) });
  }

  // src/board-ui/widgets/terminal-kanban/TerminalKanban.tsx
  function TerminalKanban({
    visibleTerminals,
    terminalsAvailable,
    kanbanMode,
    onKanbanModeChange,
    selectedTerminalId,
    linkedAskFor,
    collapsedTreeIds,
    onToggleTree,
    finishedExpanded,
    onToggleFinished,
    onOpenTerminal,
    onJumpItem
  }) {
    const segClass = (active) => `${SEG_BTN} ${active ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}`;
    return /* @__PURE__ */ a3("div", { class: "min-h-0 flex-1 overflow-y-auto bg-canvas-soft px-[26px] pt-6 pb-[72px]", children: [
      /* @__PURE__ */ a3("div", { class: "mb-[18px] flex flex-wrap items-center justify-between gap-3", children: [
        /* @__PURE__ */ a3("div", { class: "flex items-baseline gap-2.5", children: [
          /* @__PURE__ */ a3("h1", { class: "m-0 text-[18px] font-[680] tracking-[-0.02em]", children: "\u8FD0\u884C\u7EC8\u7AEF" }),
          /* @__PURE__ */ a3("span", { class: "text-[12.5px] tabular-nums text-muted", children: [
            visibleTerminals.length,
            " \u4E2A\u7EC8\u7AEF"
          ] })
        ] }),
        /* @__PURE__ */ a3("div", { class: SEG_CONTROL, children: [
          /* @__PURE__ */ a3("button", { type: "button", class: segClass(kanbanMode === "tree"), onClick: () => onKanbanModeChange("tree"), children: "hc tree" }),
          /* @__PURE__ */ a3("button", { type: "button", class: segClass(kanbanMode === "columns"), onClick: () => onKanbanModeChange("columns"), children: "\u72B6\u6001\u5217" }),
          /* @__PURE__ */ a3("button", { type: "button", class: segClass(kanbanMode === "runs"), onClick: () => onKanbanModeChange("runs"), children: "Team / Run" })
        ] })
      ] }),
      kanbanMode === "tree" ? /* @__PURE__ */ a3(
        TerminalTreeView,
        {
          visibleTerminals,
          selectedTerminalId,
          linkedAskFor,
          collapsedTreeIds,
          onToggleTree,
          finishedExpanded,
          onToggleFinished,
          onOpenTerminal,
          onJumpItem
        }
      ) : kanbanMode === "runs" ? /* @__PURE__ */ a3(
        TerminalRunsView,
        {
          visibleTerminals,
          selectedTerminalId,
          linkedAskFor,
          onOpenTerminal,
          onJumpItem
        }
      ) : /* @__PURE__ */ a3(
        TerminalColumnsView,
        {
          visibleTerminals,
          terminalsAvailable,
          selectedTerminalId,
          linkedAskFor,
          onOpenTerminal,
          onJumpItem
        }
      )
    ] });
  }

  // src/board/shared/terminal-stream.ts
  var MOUSE_TRACKING_MODES = [1e3, 1002, 1003, 1006, 1015, 1016];
  var MOUSE_TRACKING_SET = new Set(MOUSE_TRACKING_MODES);
  var ESC = 27;
  var LEFT_BRACKET = 91;
  var QUESTION = 63;
  var SEMICOLON = 59;
  var ENABLE = 104;
  var MAX_PENDING = 512;
  var EMPTY_MOUSE_TRACKING_STATE = { pending: [] };
  function codesToText(codes) {
    let result = "";
    const chunkSize = 8192;
    for (let index = 0; index < codes.length; index += chunkSize) {
      result += String.fromCharCode(...codes.slice(index, index + chunkSize));
    }
    return result;
  }
  function textToCodes(text2) {
    const codes = new Array(text2.length);
    for (let index = 0; index < text2.length; index += 1) codes[index] = text2.charCodeAt(index);
    return codes;
  }
  function isDigit(code) {
    return code >= 48 && code <= 57;
  }
  function scan(codes) {
    const output = [];
    const length = codes.length;
    let index = 0;
    while (index < length) {
      const code = codes[index];
      if (code !== ESC) {
        output.push(code);
        index += 1;
        continue;
      }
      if (index + 1 >= length) return { output, pending: codes.slice(index) };
      if (codes[index + 1] !== LEFT_BRACKET) {
        output.push(code);
        index += 1;
        continue;
      }
      if (index + 2 >= length) return { output, pending: codes.slice(index) };
      if (codes[index + 2] !== QUESTION) {
        output.push(code);
        index += 1;
        continue;
      }
      let cursor = index + 3;
      let overflowed = false;
      while (cursor < length) {
        const current = codes[cursor];
        if (isDigit(current) || current === SEMICOLON) {
          cursor += 1;
          if (cursor - index > MAX_PENDING) {
            overflowed = true;
            break;
          }
          continue;
        }
        break;
      }
      if (overflowed) {
        for (let copy = index; copy < cursor; copy += 1) output.push(codes[copy]);
        index = cursor;
        continue;
      }
      if (cursor >= length) return { output, pending: codes.slice(index) };
      const final = codes[cursor];
      if (final === ENABLE) {
        const rawParams = codesToText(codes.slice(index + 3, cursor));
        const parts = rawParams.split(";");
        if (parts.length > 0 && parts.every((part) => /^\d+$/.test(part))) {
          const numbers = parts.map((part) => Number(part));
          const kept = numbers.filter((number) => !MOUSE_TRACKING_SET.has(number));
          if (kept.length !== numbers.length) {
            if (kept.length > 0) {
              const rewritten = `${kept.join(";")}h`;
              output.push(ESC, LEFT_BRACKET, QUESTION);
              for (let charIndex = 0; charIndex < rewritten.length; charIndex += 1) {
                output.push(rewritten.charCodeAt(charIndex));
              }
            }
            index = cursor + 1;
            continue;
          }
        }
      }
      for (let copy = index; copy <= cursor; copy += 1) output.push(codes[copy]);
      index = cursor + 1;
    }
    return { output, pending: [] };
  }
  function filterMouseTrackingBytes(state, input) {
    const combined = new Array(state.pending.length + input.length);
    for (let index = 0; index < state.pending.length; index += 1) combined[index] = state.pending[index];
    for (let index = 0; index < input.length; index += 1) combined[state.pending.length + index] = input[index];
    const scanned = scan(combined);
    return {
      state: scanned.pending.length > 0 ? { pending: scanned.pending } : EMPTY_MOUSE_TRACKING_STATE,
      bytes: Uint8Array.from(scanned.output)
    };
  }
  function filterMouseTrackingText(state, input) {
    const combined = [...state.pending, ...textToCodes(input)];
    const scanned = scan(combined);
    return {
      state: scanned.pending.length > 0 ? { pending: scanned.pending } : EMPTY_MOUSE_TRACKING_STATE,
      text: codesToText(scanned.output)
    };
  }
  function encodeBytesBase64(bytes) {
    let binary = "";
    const chunkSize = 32768;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return btoa(binary);
  }
  function encodeUtf8Base64(text2) {
    return encodeBytesBase64(new TextEncoder().encode(text2));
  }
  function splitUtf8Text(text2, maxBytes = 64 * 1024) {
    if (!text2) return [];
    if (!Number.isInteger(maxBytes) || maxBytes < 4) throw new RangeError(`Invalid UTF-8 chunk size: ${String(maxBytes)}`);
    const encoder = new TextEncoder();
    const chunks = [];
    let current = "";
    let currentBytes = 0;
    for (const character of text2) {
      const size = encoder.encode(character).length;
      if (size > maxBytes) {
        if (current) {
          chunks.push(current);
          current = "";
          currentBytes = 0;
        }
        chunks.push(character);
        continue;
      }
      if (current && currentBytes + size > maxBytes) {
        chunks.push(current);
        current = "";
        currentBytes = 0;
      }
      current += character;
      currentBytes += size;
    }
    if (current) chunks.push(current);
    return chunks;
  }

  // src/board-ui/features/terminal-interactive/terminal-mode.ts
  function resolveTerminalModeView(input) {
    const snapshotPhase = input.phase === "snapshot";
    const interactiveRequested = input.terminalLive && input.modePref === "interactive" && !input.fallbackReason && !snapshotPhase;
    const effectiveMode = snapshotPhase ? "observe" : input.interactiveActive || interactiveRequested && input.phase !== "live" ? "interactive" : "observe";
    const interactiveDisabled = !input.terminalLive || snapshotPhase || input.fallbackReason !== null && !input.interactiveActive;
    return { effectiveMode, interactiveDisabled };
  }

  // node_modules/@xterm/xterm/lib/xterm.mjs
  /**
   * Copyright (c) 2014-2024 The xterm.js authors. All rights reserved.
   * @license MIT
   *
   * Copyright (c) 2012-2013, Christopher Jeffrey (MIT License)
   * @license MIT
   *
   * Originally forked from (with the author's permission):
   *   Fabrice Bellard's javascript vt100 for jslinux:
   *   http://bellard.org/jslinux/
   *   Copyright (c) 2011 Fabrice Bellard
   */
  var zs = Object.defineProperty;
  var Rl = Object.getOwnPropertyDescriptor;
  var Ll = (s17, t3) => {
    for (var e3 in t3) zs(s17, e3, { get: t3[e3], enumerable: true });
  };
  var M = (s17, t3, e3, i3) => {
    for (var r3 = i3 > 1 ? void 0 : i3 ? Rl(t3, e3) : t3, n2 = s17.length - 1, o5; n2 >= 0; n2--) (o5 = s17[n2]) && (r3 = (i3 ? o5(t3, e3, r3) : o5(r3)) || r3);
    return i3 && r3 && zs(t3, e3, r3), r3;
  };
  var S2 = (s17, t3) => (e3, i3) => t3(e3, i3, s17);
  var Gs = "Terminal input";
  var mi = { get: () => Gs, set: (s17) => Gs = s17 };
  var $s = "Too much output to announce, navigate to rows manually to read";
  var _i = { get: () => $s, set: (s17) => $s = s17 };
  function Al(s17) {
    return s17.replace(/\r?\n/g, "\r");
  }
  function kl(s17, t3) {
    return t3 ? "\x1B[200~" + s17 + "\x1B[201~" : s17;
  }
  function Vs(s17, t3) {
    s17.clipboardData && s17.clipboardData.setData("text/plain", t3.selectionText), s17.preventDefault();
  }
  function qs(s17, t3, e3, i3) {
    if (s17.stopPropagation(), s17.clipboardData) {
      let r3 = s17.clipboardData.getData("text/plain");
      Cn2(r3, t3, e3, i3);
    }
  }
  function Cn2(s17, t3, e3, i3) {
    s17 = Al(s17), s17 = kl(s17, e3.decPrivateModes.bracketedPasteMode && i3.rawOptions.ignoreBracketedPasteMode !== true), e3.triggerDataEvent(s17, true), t3.value = "";
  }
  function Mn2(s17, t3, e3) {
    let i3 = e3.getBoundingClientRect(), r3 = s17.clientX - i3.left - 10, n2 = s17.clientY - i3.top - 10;
    t3.style.width = "20px", t3.style.height = "20px", t3.style.left = `${r3}px`, t3.style.top = `${n2}px`, t3.style.zIndex = "1000", t3.focus();
  }
  function Pn2(s17, t3, e3, i3, r3) {
    Mn2(s17, t3, e3), r3 && i3.rightClickSelect(s17), t3.value = i3.selectionText, t3.select();
  }
  function Ce(s17) {
    return s17 > 65535 ? (s17 -= 65536, String.fromCharCode((s17 >> 10) + 55296) + String.fromCharCode(s17 % 1024 + 56320)) : String.fromCharCode(s17);
  }
  function It2(s17, t3 = 0, e3 = s17.length) {
    let i3 = "";
    for (let r3 = t3; r3 < e3; ++r3) {
      let n2 = s17[r3];
      n2 > 65535 ? (n2 -= 65536, i3 += String.fromCharCode((n2 >> 10) + 55296) + String.fromCharCode(n2 % 1024 + 56320)) : i3 += String.fromCharCode(n2);
    }
    return i3;
  }
  var er2 = class {
    constructor() {
      this._interim = 0;
    }
    clear() {
      this._interim = 0;
    }
    decode(t3, e3) {
      let i3 = t3.length;
      if (!i3) return 0;
      let r3 = 0, n2 = 0;
      if (this._interim) {
        let o5 = t3.charCodeAt(n2++);
        56320 <= o5 && o5 <= 57343 ? e3[r3++] = (this._interim - 55296) * 1024 + o5 - 56320 + 65536 : (e3[r3++] = this._interim, e3[r3++] = o5), this._interim = 0;
      }
      for (let o5 = n2; o5 < i3; ++o5) {
        let l3 = t3.charCodeAt(o5);
        if (55296 <= l3 && l3 <= 56319) {
          if (++o5 >= i3) return this._interim = l3, r3;
          let a7 = t3.charCodeAt(o5);
          56320 <= a7 && a7 <= 57343 ? e3[r3++] = (l3 - 55296) * 1024 + a7 - 56320 + 65536 : (e3[r3++] = l3, e3[r3++] = a7);
          continue;
        }
        l3 !== 65279 && (e3[r3++] = l3);
      }
      return r3;
    }
  };
  var tr2 = class {
    constructor() {
      this.interim = new Uint8Array(3);
    }
    clear() {
      this.interim.fill(0);
    }
    decode(t3, e3) {
      let i3 = t3.length;
      if (!i3) return 0;
      let r3 = 0, n2, o5, l3, a7, u3 = 0, h4 = 0;
      if (this.interim[0]) {
        let _5 = false, p3 = this.interim[0];
        p3 &= (p3 & 224) === 192 ? 31 : (p3 & 240) === 224 ? 15 : 7;
        let m3 = 0, f4;
        for (; (f4 = this.interim[++m3] & 63) && m3 < 4; ) p3 <<= 6, p3 |= f4;
        let A3 = (this.interim[0] & 224) === 192 ? 2 : (this.interim[0] & 240) === 224 ? 3 : 4, R = A3 - m3;
        for (; h4 < R; ) {
          if (h4 >= i3) return 0;
          if (f4 = t3[h4++], (f4 & 192) !== 128) {
            h4--, _5 = true;
            break;
          } else this.interim[m3++] = f4, p3 <<= 6, p3 |= f4 & 63;
        }
        _5 || (A3 === 2 ? p3 < 128 ? h4-- : e3[r3++] = p3 : A3 === 3 ? p3 < 2048 || p3 >= 55296 && p3 <= 57343 || p3 === 65279 || (e3[r3++] = p3) : p3 < 65536 || p3 > 1114111 || (e3[r3++] = p3)), this.interim.fill(0);
      }
      let c3 = i3 - 4, d2 = h4;
      for (; d2 < i3; ) {
        for (; d2 < c3 && !((n2 = t3[d2]) & 128) && !((o5 = t3[d2 + 1]) & 128) && !((l3 = t3[d2 + 2]) & 128) && !((a7 = t3[d2 + 3]) & 128); ) e3[r3++] = n2, e3[r3++] = o5, e3[r3++] = l3, e3[r3++] = a7, d2 += 4;
        if (n2 = t3[d2++], n2 < 128) e3[r3++] = n2;
        else if ((n2 & 224) === 192) {
          if (d2 >= i3) return this.interim[0] = n2, r3;
          if (o5 = t3[d2++], (o5 & 192) !== 128) {
            d2--;
            continue;
          }
          if (u3 = (n2 & 31) << 6 | o5 & 63, u3 < 128) {
            d2--;
            continue;
          }
          e3[r3++] = u3;
        } else if ((n2 & 240) === 224) {
          if (d2 >= i3) return this.interim[0] = n2, r3;
          if (o5 = t3[d2++], (o5 & 192) !== 128) {
            d2--;
            continue;
          }
          if (d2 >= i3) return this.interim[0] = n2, this.interim[1] = o5, r3;
          if (l3 = t3[d2++], (l3 & 192) !== 128) {
            d2--;
            continue;
          }
          if (u3 = (n2 & 15) << 12 | (o5 & 63) << 6 | l3 & 63, u3 < 2048 || u3 >= 55296 && u3 <= 57343 || u3 === 65279) continue;
          e3[r3++] = u3;
        } else if ((n2 & 248) === 240) {
          if (d2 >= i3) return this.interim[0] = n2, r3;
          if (o5 = t3[d2++], (o5 & 192) !== 128) {
            d2--;
            continue;
          }
          if (d2 >= i3) return this.interim[0] = n2, this.interim[1] = o5, r3;
          if (l3 = t3[d2++], (l3 & 192) !== 128) {
            d2--;
            continue;
          }
          if (d2 >= i3) return this.interim[0] = n2, this.interim[1] = o5, this.interim[2] = l3, r3;
          if (a7 = t3[d2++], (a7 & 192) !== 128) {
            d2--;
            continue;
          }
          if (u3 = (n2 & 7) << 18 | (o5 & 63) << 12 | (l3 & 63) << 6 | a7 & 63, u3 < 65536 || u3 > 1114111) continue;
          e3[r3++] = u3;
        }
      }
      return r3;
    }
  };
  var ir2 = "";
  var we2 = " ";
  var De2 = class s3 {
    constructor() {
      this.fg = 0;
      this.bg = 0;
      this.extended = new rt2();
    }
    static toColorRGB(t3) {
      return [t3 >>> 16 & 255, t3 >>> 8 & 255, t3 & 255];
    }
    static fromColorRGB(t3) {
      return (t3[0] & 255) << 16 | (t3[1] & 255) << 8 | t3[2] & 255;
    }
    clone() {
      let t3 = new s3();
      return t3.fg = this.fg, t3.bg = this.bg, t3.extended = this.extended.clone(), t3;
    }
    isInverse() {
      return this.fg & 67108864;
    }
    isBold() {
      return this.fg & 134217728;
    }
    isUnderline() {
      return this.hasExtendedAttrs() && this.extended.underlineStyle !== 0 ? 1 : this.fg & 268435456;
    }
    isBlink() {
      return this.fg & 536870912;
    }
    isInvisible() {
      return this.fg & 1073741824;
    }
    isItalic() {
      return this.bg & 67108864;
    }
    isDim() {
      return this.bg & 134217728;
    }
    isStrikethrough() {
      return this.fg & 2147483648;
    }
    isProtected() {
      return this.bg & 536870912;
    }
    isOverline() {
      return this.bg & 1073741824;
    }
    getFgColorMode() {
      return this.fg & 50331648;
    }
    getBgColorMode() {
      return this.bg & 50331648;
    }
    isFgRGB() {
      return (this.fg & 50331648) === 50331648;
    }
    isBgRGB() {
      return (this.bg & 50331648) === 50331648;
    }
    isFgPalette() {
      return (this.fg & 50331648) === 16777216 || (this.fg & 50331648) === 33554432;
    }
    isBgPalette() {
      return (this.bg & 50331648) === 16777216 || (this.bg & 50331648) === 33554432;
    }
    isFgDefault() {
      return (this.fg & 50331648) === 0;
    }
    isBgDefault() {
      return (this.bg & 50331648) === 0;
    }
    isAttributeDefault() {
      return this.fg === 0 && this.bg === 0;
    }
    getFgColor() {
      switch (this.fg & 50331648) {
        case 16777216:
        case 33554432:
          return this.fg & 255;
        case 50331648:
          return this.fg & 16777215;
        default:
          return -1;
      }
    }
    getBgColor() {
      switch (this.bg & 50331648) {
        case 16777216:
        case 33554432:
          return this.bg & 255;
        case 50331648:
          return this.bg & 16777215;
        default:
          return -1;
      }
    }
    hasExtendedAttrs() {
      return this.bg & 268435456;
    }
    updateExtended() {
      this.extended.isEmpty() ? this.bg &= -268435457 : this.bg |= 268435456;
    }
    getUnderlineColor() {
      if (this.bg & 268435456 && ~this.extended.underlineColor) switch (this.extended.underlineColor & 50331648) {
        case 16777216:
        case 33554432:
          return this.extended.underlineColor & 255;
        case 50331648:
          return this.extended.underlineColor & 16777215;
        default:
          return this.getFgColor();
      }
      return this.getFgColor();
    }
    getUnderlineColorMode() {
      return this.bg & 268435456 && ~this.extended.underlineColor ? this.extended.underlineColor & 50331648 : this.getFgColorMode();
    }
    isUnderlineColorRGB() {
      return this.bg & 268435456 && ~this.extended.underlineColor ? (this.extended.underlineColor & 50331648) === 50331648 : this.isFgRGB();
    }
    isUnderlineColorPalette() {
      return this.bg & 268435456 && ~this.extended.underlineColor ? (this.extended.underlineColor & 50331648) === 16777216 || (this.extended.underlineColor & 50331648) === 33554432 : this.isFgPalette();
    }
    isUnderlineColorDefault() {
      return this.bg & 268435456 && ~this.extended.underlineColor ? (this.extended.underlineColor & 50331648) === 0 : this.isFgDefault();
    }
    getUnderlineStyle() {
      return this.fg & 268435456 ? this.bg & 268435456 ? this.extended.underlineStyle : 1 : 0;
    }
    getUnderlineVariantOffset() {
      return this.extended.underlineVariantOffset;
    }
  };
  var rt2 = class s4 {
    constructor(t3 = 0, e3 = 0) {
      this._ext = 0;
      this._urlId = 0;
      this._ext = t3, this._urlId = e3;
    }
    get ext() {
      return this._urlId ? this._ext & -469762049 | this.underlineStyle << 26 : this._ext;
    }
    set ext(t3) {
      this._ext = t3;
    }
    get underlineStyle() {
      return this._urlId ? 5 : (this._ext & 469762048) >> 26;
    }
    set underlineStyle(t3) {
      this._ext &= -469762049, this._ext |= t3 << 26 & 469762048;
    }
    get underlineColor() {
      return this._ext & 67108863;
    }
    set underlineColor(t3) {
      this._ext &= -67108864, this._ext |= t3 & 67108863;
    }
    get urlId() {
      return this._urlId;
    }
    set urlId(t3) {
      this._urlId = t3;
    }
    get underlineVariantOffset() {
      let t3 = (this._ext & 3758096384) >> 29;
      return t3 < 0 ? t3 ^ 4294967288 : t3;
    }
    set underlineVariantOffset(t3) {
      this._ext &= 536870911, this._ext |= t3 << 29 & 3758096384;
    }
    clone() {
      return new s4(this._ext, this._urlId);
    }
    isEmpty() {
      return this.underlineStyle === 0 && this._urlId === 0;
    }
  };
  var q2 = class s5 extends De2 {
    constructor() {
      super(...arguments);
      this.content = 0;
      this.fg = 0;
      this.bg = 0;
      this.extended = new rt2();
      this.combinedData = "";
    }
    static fromCharData(e3) {
      let i3 = new s5();
      return i3.setFromCharData(e3), i3;
    }
    isCombined() {
      return this.content & 2097152;
    }
    getWidth() {
      return this.content >> 22;
    }
    getChars() {
      return this.content & 2097152 ? this.combinedData : this.content & 2097151 ? Ce(this.content & 2097151) : "";
    }
    getCode() {
      return this.isCombined() ? this.combinedData.charCodeAt(this.combinedData.length - 1) : this.content & 2097151;
    }
    setFromCharData(e3) {
      this.fg = e3[0], this.bg = 0;
      let i3 = false;
      if (e3[1].length > 2) i3 = true;
      else if (e3[1].length === 2) {
        let r3 = e3[1].charCodeAt(0);
        if (55296 <= r3 && r3 <= 56319) {
          let n2 = e3[1].charCodeAt(1);
          56320 <= n2 && n2 <= 57343 ? this.content = (r3 - 55296) * 1024 + n2 - 56320 + 65536 | e3[2] << 22 : i3 = true;
        } else i3 = true;
      } else this.content = e3[1].charCodeAt(0) | e3[2] << 22;
      i3 && (this.combinedData = e3[1], this.content = 2097152 | e3[2] << 22);
    }
    getAsCharData() {
      return [this.fg, this.getChars(), this.getWidth(), this.getCode()];
    }
  };
  var js = "di$target";
  var Hn2 = "di$dependencies";
  var Fn2 = /* @__PURE__ */ new Map();
  function Xs(s17) {
    return s17[Hn2] || [];
  }
  function ie(s17) {
    if (Fn2.has(s17)) return Fn2.get(s17);
    let t3 = function(e3, i3, r3) {
      if (arguments.length !== 3) throw new Error("@IServiceName-decorator can only be used to decorate a parameter");
      Pl(t3, e3, r3);
    };
    return t3._id = s17, Fn2.set(s17, t3), t3;
  }
  function Pl(s17, t3, e3) {
    t3[js] === t3 ? t3[Hn2].push({ id: s17, index: e3 }) : (t3[Hn2] = [{ id: s17, index: e3 }], t3[js] = t3);
  }
  var F2 = ie("BufferService");
  var rr2 = ie("CoreMouseService");
  var ge2 = ie("CoreService");
  var Zs = ie("CharsetService");
  var xt2 = ie("InstantiationService");
  var nr2 = ie("LogService");
  var H3 = ie("OptionsService");
  var sr2 = ie("OscLinkService");
  var Js = ie("UnicodeService");
  var Be2 = ie("DecorationService");
  var wt2 = class {
    constructor(t3, e3, i3) {
      this._bufferService = t3;
      this._optionsService = e3;
      this._oscLinkService = i3;
    }
    provideLinks(t3, e3) {
      let i3 = this._bufferService.buffer.lines.get(t3 - 1);
      if (!i3) {
        e3(void 0);
        return;
      }
      let r3 = [], n2 = this._optionsService.rawOptions.linkHandler, o5 = new q2(), l3 = i3.getTrimmedLength(), a7 = -1, u3 = -1, h4 = false;
      for (let c3 = 0; c3 < l3; c3++) if (!(u3 === -1 && !i3.hasContent(c3))) {
        if (i3.loadCell(c3, o5), o5.hasExtendedAttrs() && o5.extended.urlId) if (u3 === -1) {
          u3 = c3, a7 = o5.extended.urlId;
          continue;
        } else h4 = o5.extended.urlId !== a7;
        else u3 !== -1 && (h4 = true);
        if (h4 || u3 !== -1 && c3 === l3 - 1) {
          let d2 = this._oscLinkService.getLinkData(a7)?.uri;
          if (d2) {
            let _5 = { start: { x: u3 + 1, y: t3 }, end: { x: c3 + (!h4 && c3 === l3 - 1 ? 1 : 0), y: t3 } }, p3 = false;
            if (!n2?.allowNonHttpProtocols) try {
              let m3 = new URL(d2);
              ["http:", "https:"].includes(m3.protocol) || (p3 = true);
            } catch {
              p3 = true;
            }
            p3 || r3.push({ text: d2, range: _5, activate: (m3, f4) => n2 ? n2.activate(m3, f4, _5) : Ol(m3, f4), hover: (m3, f4) => n2?.hover?.(m3, f4, _5), leave: (m3, f4) => n2?.leave?.(m3, f4, _5) });
          }
          h4 = false, o5.hasExtendedAttrs() && o5.extended.urlId ? (u3 = c3, a7 = o5.extended.urlId) : (u3 = -1, a7 = -1);
        }
      }
      e3(r3);
    }
  };
  wt2 = M([S2(0, F2), S2(1, H3), S2(2, sr2)], wt2);
  function Ol(s17, t3) {
    if (confirm(`Do you want to navigate to ${t3}?

WARNING: This link could potentially be dangerous`)) {
      let i3 = window.open();
      if (i3) {
        try {
          i3.opener = null;
        } catch {
        }
        i3.location.href = t3;
      } else console.warn("Opening link blocked as opener could not be cleared");
    }
  }
  var nt2 = ie("CharSizeService");
  var ae = ie("CoreBrowserService");
  var Dt2 = ie("MouseService");
  var ce2 = ie("RenderService");
  var Qs = ie("SelectionService");
  var or2 = ie("CharacterJoinerService");
  var Re2 = ie("ThemeService");
  var lr2 = ie("LinkProviderService");
  var Wn2 = class {
    constructor() {
      this.listeners = [], this.unexpectedErrorHandler = function(t3) {
        setTimeout(() => {
          throw t3.stack ? ar2.isErrorNoTelemetry(t3) ? new ar2(t3.message + `

` + t3.stack) : new Error(t3.message + `

` + t3.stack) : t3;
        }, 0);
      };
    }
    addListener(t3) {
      return this.listeners.push(t3), () => {
        this._removeListener(t3);
      };
    }
    emit(t3) {
      this.listeners.forEach((e3) => {
        e3(t3);
      });
    }
    _removeListener(t3) {
      this.listeners.splice(this.listeners.indexOf(t3), 1);
    }
    setUnexpectedErrorHandler(t3) {
      this.unexpectedErrorHandler = t3;
    }
    getUnexpectedErrorHandler() {
      return this.unexpectedErrorHandler;
    }
    onUnexpectedError(t3) {
      this.unexpectedErrorHandler(t3), this.emit(t3);
    }
    onUnexpectedExternalError(t3) {
      this.unexpectedErrorHandler(t3);
    }
  };
  var Bl = new Wn2();
  function Lt2(s17) {
    Nl(s17) || Bl.onUnexpectedError(s17);
  }
  var Un2 = "Canceled";
  function Nl(s17) {
    return s17 instanceof bi ? true : s17 instanceof Error && s17.name === Un2 && s17.message === Un2;
  }
  var bi = class extends Error {
    constructor() {
      super(Un2), this.name = this.message;
    }
  };
  function eo(s17) {
    return s17 ? new Error(`Illegal argument: ${s17}`) : new Error("Illegal argument");
  }
  var ar2 = class s6 extends Error {
    constructor(t3) {
      super(t3), this.name = "CodeExpectedError";
    }
    static fromError(t3) {
      if (t3 instanceof s6) return t3;
      let e3 = new s6();
      return e3.message = t3.message, e3.stack = t3.stack, e3;
    }
    static isErrorNoTelemetry(t3) {
      return t3.name === "CodeExpectedError";
    }
  };
  var Rt2 = class s7 extends Error {
    constructor(t3) {
      super(t3 || "An unexpected bug occurred."), Object.setPrototypeOf(this, s7.prototype);
    }
  };
  function Fl(s17, t3, e3 = 0, i3 = s17.length) {
    let r3 = e3, n2 = i3;
    for (; r3 < n2; ) {
      let o5 = Math.floor((r3 + n2) / 2);
      t3(s17[o5]) ? r3 = o5 + 1 : n2 = o5;
    }
    return r3 - 1;
  }
  var cr2 = class cr3 {
    constructor(t3) {
      this._array = t3;
      this._findLastMonotonousLastIdx = 0;
    }
    findLastMonotonous(t3) {
      if (cr3.assertInvariants) {
        if (this._prevFindLastPredicate) {
          for (let i3 of this._array) if (this._prevFindLastPredicate(i3) && !t3(i3)) throw new Error("MonotonousArray: current predicate must be weaker than (or equal to) the previous predicate.");
        }
        this._prevFindLastPredicate = t3;
      }
      let e3 = Fl(this._array, t3, this._findLastMonotonousLastIdx);
      return this._findLastMonotonousLastIdx = e3 + 1, e3 === -1 ? void 0 : this._array[e3];
    }
  };
  cr2.assertInvariants = false;
  function Se(s17, t3 = 0) {
    return s17[s17.length - (1 + t3)];
  }
  var ro;
  ((l3) => {
    function s17(a7) {
      return a7 < 0;
    }
    l3.isLessThan = s17;
    function t3(a7) {
      return a7 <= 0;
    }
    l3.isLessThanOrEqual = t3;
    function e3(a7) {
      return a7 > 0;
    }
    l3.isGreaterThan = e3;
    function i3(a7) {
      return a7 === 0;
    }
    l3.isNeitherLessOrGreaterThan = i3, l3.greaterThan = 1, l3.lessThan = -1, l3.neitherLessOrGreaterThan = 0;
  })(ro ||= {});
  function no(s17, t3) {
    return (e3, i3) => t3(s17(e3), s17(i3));
  }
  var so = (s17, t3) => s17 - t3;
  var At2 = class At3 {
    constructor(t3) {
      this.iterate = t3;
    }
    forEach(t3) {
      this.iterate((e3) => (t3(e3), true));
    }
    toArray() {
      let t3 = [];
      return this.iterate((e3) => (t3.push(e3), true)), t3;
    }
    filter(t3) {
      return new At3((e3) => this.iterate((i3) => t3(i3) ? e3(i3) : true));
    }
    map(t3) {
      return new At3((e3) => this.iterate((i3) => e3(t3(i3))));
    }
    some(t3) {
      let e3 = false;
      return this.iterate((i3) => (e3 = t3(i3), !e3)), e3;
    }
    findFirst(t3) {
      let e3;
      return this.iterate((i3) => t3(i3) ? (e3 = i3, false) : true), e3;
    }
    findLast(t3) {
      let e3;
      return this.iterate((i3) => (t3(i3) && (e3 = i3), true)), e3;
    }
    findLastMaxBy(t3) {
      let e3, i3 = true;
      return this.iterate((r3) => ((i3 || ro.isGreaterThan(t3(r3, e3))) && (i3 = false, e3 = r3), true)), e3;
    }
  };
  At2.empty = new At2((t3) => {
  });
  function co(s17, t3) {
    let e3 = /* @__PURE__ */ Object.create(null);
    for (let i3 of s17) {
      let r3 = t3(i3), n2 = e3[r3];
      n2 || (n2 = e3[r3] = []), n2.push(i3);
    }
    return e3;
  }
  var lo;
  var ao;
  var oo = class {
    constructor(t3, e3) {
      this.toKey = e3;
      this._map = /* @__PURE__ */ new Map();
      this[lo] = "SetWithKey";
      for (let i3 of t3) this.add(i3);
    }
    get size() {
      return this._map.size;
    }
    add(t3) {
      let e3 = this.toKey(t3);
      return this._map.set(e3, t3), this;
    }
    delete(t3) {
      return this._map.delete(this.toKey(t3));
    }
    has(t3) {
      return this._map.has(this.toKey(t3));
    }
    *entries() {
      for (let t3 of this._map.values()) yield [t3, t3];
    }
    keys() {
      return this.values();
    }
    *values() {
      for (let t3 of this._map.values()) yield t3;
    }
    clear() {
      this._map.clear();
    }
    forEach(t3, e3) {
      this._map.forEach((i3) => t3.call(e3, i3, i3, this));
    }
    [(ao = Symbol.iterator, lo = Symbol.toStringTag, ao)]() {
      return this.values();
    }
  };
  var ur2 = class {
    constructor() {
      this.map = /* @__PURE__ */ new Map();
    }
    add(t3, e3) {
      let i3 = this.map.get(t3);
      i3 || (i3 = /* @__PURE__ */ new Set(), this.map.set(t3, i3)), i3.add(e3);
    }
    delete(t3, e3) {
      let i3 = this.map.get(t3);
      i3 && (i3.delete(e3), i3.size === 0 && this.map.delete(t3));
    }
    forEach(t3, e3) {
      let i3 = this.map.get(t3);
      i3 && i3.forEach(e3);
    }
    get(t3) {
      let e3 = this.map.get(t3);
      return e3 || /* @__PURE__ */ new Set();
    }
  };
  function Kn2(s17, t3) {
    let e3 = this, i3 = false, r3;
    return function() {
      if (i3) return r3;
      if (i3 = true, t3) try {
        r3 = s17.apply(e3, arguments);
      } finally {
        t3();
      }
      else r3 = s17.apply(e3, arguments);
      return r3;
    };
  }
  var zn2;
  ((O4) => {
    function s17(I2) {
      return I2 && typeof I2 == "object" && typeof I2[Symbol.iterator] == "function";
    }
    O4.is = s17;
    let t3 = Object.freeze([]);
    function e3() {
      return t3;
    }
    O4.empty = e3;
    function* i3(I2) {
      yield I2;
    }
    O4.single = i3;
    function r3(I2) {
      return s17(I2) ? I2 : i3(I2);
    }
    O4.wrap = r3;
    function n2(I2) {
      return I2 || t3;
    }
    O4.from = n2;
    function* o5(I2) {
      for (let k2 = I2.length - 1; k2 >= 0; k2--) yield I2[k2];
    }
    O4.reverse = o5;
    function l3(I2) {
      return !I2 || I2[Symbol.iterator]().next().done === true;
    }
    O4.isEmpty = l3;
    function a7(I2) {
      return I2[Symbol.iterator]().next().value;
    }
    O4.first = a7;
    function u3(I2, k2) {
      let P3 = 0;
      for (let oe of I2) if (k2(oe, P3++)) return true;
      return false;
    }
    O4.some = u3;
    function h4(I2, k2) {
      for (let P3 of I2) if (k2(P3)) return P3;
    }
    O4.find = h4;
    function* c3(I2, k2) {
      for (let P3 of I2) k2(P3) && (yield P3);
    }
    O4.filter = c3;
    function* d2(I2, k2) {
      let P3 = 0;
      for (let oe of I2) yield k2(oe, P3++);
    }
    O4.map = d2;
    function* _5(I2, k2) {
      let P3 = 0;
      for (let oe of I2) yield* k2(oe, P3++);
    }
    O4.flatMap = _5;
    function* p3(...I2) {
      for (let k2 of I2) yield* k2;
    }
    O4.concat = p3;
    function m3(I2, k2, P3) {
      let oe = P3;
      for (let Me2 of I2) oe = k2(oe, Me2);
      return oe;
    }
    O4.reduce = m3;
    function* f4(I2, k2, P3 = I2.length) {
      for (k2 < 0 && (k2 += I2.length), P3 < 0 ? P3 += I2.length : P3 > I2.length && (P3 = I2.length); k2 < P3; k2++) yield I2[k2];
    }
    O4.slice = f4;
    function A3(I2, k2 = Number.POSITIVE_INFINITY) {
      let P3 = [];
      if (k2 === 0) return [P3, I2];
      let oe = I2[Symbol.iterator]();
      for (let Me2 = 0; Me2 < k2; Me2++) {
        let Pe2 = oe.next();
        if (Pe2.done) return [P3, O4.empty()];
        P3.push(Pe2.value);
      }
      return [P3, { [Symbol.iterator]() {
        return oe;
      } }];
    }
    O4.consume = A3;
    async function R(I2) {
      let k2 = [];
      for await (let P3 of I2) k2.push(P3);
      return Promise.resolve(k2);
    }
    O4.asyncToArray = R;
  })(zn2 ||= {});
  var Wl = false;
  var dt2 = null;
  var hr2 = class hr3 {
    constructor() {
      this.livingDisposables = /* @__PURE__ */ new Map();
    }
    getDisposableData(t3) {
      let e3 = this.livingDisposables.get(t3);
      return e3 || (e3 = { parent: null, source: null, isSingleton: false, value: t3, idx: hr3.idx++ }, this.livingDisposables.set(t3, e3)), e3;
    }
    trackDisposable(t3) {
      let e3 = this.getDisposableData(t3);
      e3.source || (e3.source = new Error().stack);
    }
    setParent(t3, e3) {
      let i3 = this.getDisposableData(t3);
      i3.parent = e3;
    }
    markAsDisposed(t3) {
      this.livingDisposables.delete(t3);
    }
    markAsSingleton(t3) {
      this.getDisposableData(t3).isSingleton = true;
    }
    getRootParent(t3, e3) {
      let i3 = e3.get(t3);
      if (i3) return i3;
      let r3 = t3.parent ? this.getRootParent(this.getDisposableData(t3.parent), e3) : t3;
      return e3.set(t3, r3), r3;
    }
    getTrackedDisposables() {
      let t3 = /* @__PURE__ */ new Map();
      return [...this.livingDisposables.entries()].filter(([, i3]) => i3.source !== null && !this.getRootParent(i3, t3).isSingleton).flatMap(([i3]) => i3);
    }
    computeLeakingDisposables(t3 = 10, e3) {
      let i3;
      if (e3) i3 = e3;
      else {
        let a7 = /* @__PURE__ */ new Map(), u3 = [...this.livingDisposables.values()].filter((c3) => c3.source !== null && !this.getRootParent(c3, a7).isSingleton);
        if (u3.length === 0) return;
        let h4 = new Set(u3.map((c3) => c3.value));
        if (i3 = u3.filter((c3) => !(c3.parent && h4.has(c3.parent))), i3.length === 0) throw new Error("There are cyclic diposable chains!");
      }
      if (!i3) return;
      function r3(a7) {
        function u3(c3, d2) {
          for (; c3.length > 0 && d2.some((_5) => typeof _5 == "string" ? _5 === c3[0] : c3[0].match(_5)); ) c3.shift();
        }
        let h4 = a7.source.split(`
`).map((c3) => c3.trim().replace("at ", "")).filter((c3) => c3 !== "");
        return u3(h4, ["Error", /^trackDisposable \(.*\)$/, /^DisposableTracker.trackDisposable \(.*\)$/]), h4.reverse();
      }
      let n2 = new ur2();
      for (let a7 of i3) {
        let u3 = r3(a7);
        for (let h4 = 0; h4 <= u3.length; h4++) n2.add(u3.slice(0, h4).join(`
`), a7);
      }
      i3.sort(no((a7) => a7.idx, so));
      let o5 = "", l3 = 0;
      for (let a7 of i3.slice(0, t3)) {
        l3++;
        let u3 = r3(a7), h4 = [];
        for (let c3 = 0; c3 < u3.length; c3++) {
          let d2 = u3[c3];
          d2 = `(shared with ${n2.get(u3.slice(0, c3 + 1).join(`
`)).size}/${i3.length} leaks) at ${d2}`;
          let p3 = n2.get(u3.slice(0, c3).join(`
`)), m3 = co([...p3].map((f4) => r3(f4)[c3]), (f4) => f4);
          delete m3[u3[c3]];
          for (let [f4, A3] of Object.entries(m3)) h4.unshift(`    - stacktraces of ${A3.length} other leaks continue with ${f4}`);
          h4.unshift(d2);
        }
        o5 += `


==================== Leaking disposable ${l3}/${i3.length}: ${a7.value.constructor.name} ====================
${h4.join(`
`)}
============================================================

`;
      }
      return i3.length > t3 && (o5 += `


... and ${i3.length - t3} more leaking disposables

`), { leaks: i3, details: o5 };
    }
  };
  hr2.idx = 0;
  function Ul(s17) {
    dt2 = s17;
  }
  if (Wl) {
    let s17 = "__is_disposable_tracked__";
    Ul(new class {
      trackDisposable(t3) {
        let e3 = new Error("Potentially leaked disposable").stack;
        setTimeout(() => {
          t3[s17] || console.log(e3);
        }, 3e3);
      }
      setParent(t3, e3) {
        if (t3 && t3 !== D4.None) try {
          t3[s17] = true;
        } catch {
        }
      }
      markAsDisposed(t3) {
        if (t3 && t3 !== D4.None) try {
          t3[s17] = true;
        } catch {
        }
      }
      markAsSingleton(t3) {
      }
    }());
  }
  function fr2(s17) {
    return dt2?.trackDisposable(s17), s17;
  }
  function pr2(s17) {
    dt2?.markAsDisposed(s17);
  }
  function vi(s17, t3) {
    dt2?.setParent(s17, t3);
  }
  function Kl(s17, t3) {
    if (dt2) for (let e3 of s17) dt2.setParent(e3, t3);
  }
  function Gn2(s17) {
    return dt2?.markAsSingleton(s17), s17;
  }
  function Ne2(s17) {
    if (zn2.is(s17)) {
      let t3 = [];
      for (let e3 of s17) if (e3) try {
        e3.dispose();
      } catch (i3) {
        t3.push(i3);
      }
      if (t3.length === 1) throw t3[0];
      if (t3.length > 1) throw new AggregateError(t3, "Encountered errors while disposing of store");
      return Array.isArray(s17) ? [] : s17;
    } else if (s17) return s17.dispose(), s17;
  }
  function ho(...s17) {
    let t3 = C3(() => Ne2(s17));
    return Kl(s17, t3), t3;
  }
  function C3(s17) {
    let t3 = fr2({ dispose: Kn2(() => {
      pr2(t3), s17();
    }) });
    return t3;
  }
  var dr2 = class dr3 {
    constructor() {
      this._toDispose = /* @__PURE__ */ new Set();
      this._isDisposed = false;
      fr2(this);
    }
    dispose() {
      this._isDisposed || (pr2(this), this._isDisposed = true, this.clear());
    }
    get isDisposed() {
      return this._isDisposed;
    }
    clear() {
      if (this._toDispose.size !== 0) try {
        Ne2(this._toDispose);
      } finally {
        this._toDispose.clear();
      }
    }
    add(t3) {
      if (!t3) return t3;
      if (t3 === this) throw new Error("Cannot register a disposable on itself!");
      return vi(t3, this), this._isDisposed ? dr3.DISABLE_DISPOSED_WARNING || console.warn(new Error("Trying to add a disposable to a DisposableStore that has already been disposed of. The added object will be leaked!").stack) : this._toDispose.add(t3), t3;
    }
    delete(t3) {
      if (t3) {
        if (t3 === this) throw new Error("Cannot dispose a disposable on itself!");
        this._toDispose.delete(t3), t3.dispose();
      }
    }
    deleteAndLeak(t3) {
      t3 && this._toDispose.has(t3) && (this._toDispose.delete(t3), vi(t3, null));
    }
  };
  dr2.DISABLE_DISPOSED_WARNING = false;
  var Ee2 = dr2;
  var D4 = class {
    constructor() {
      this._store = new Ee2();
      fr2(this), vi(this._store, this);
    }
    dispose() {
      pr2(this), this._store.dispose();
    }
    _register(t3) {
      if (t3 === this) throw new Error("Cannot register a disposable on itself!");
      return this._store.add(t3);
    }
  };
  D4.None = Object.freeze({ dispose() {
  } });
  var ye = class {
    constructor() {
      this._isDisposed = false;
      fr2(this);
    }
    get value() {
      return this._isDisposed ? void 0 : this._value;
    }
    set value(t3) {
      this._isDisposed || t3 === this._value || (this._value?.dispose(), t3 && vi(t3, this), this._value = t3);
    }
    clear() {
      this.value = void 0;
    }
    dispose() {
      this._isDisposed = true, pr2(this), this._value?.dispose(), this._value = void 0;
    }
    clearAndLeak() {
      let t3 = this._value;
      return this._value = void 0, t3 && vi(t3, null), t3;
    }
  };
  var fe2 = typeof window == "object" ? window : globalThis;
  var kt = class kt2 {
    constructor(t3) {
      this.element = t3, this.next = kt2.Undefined, this.prev = kt2.Undefined;
    }
  };
  kt.Undefined = new kt(void 0);
  var G2 = kt;
  var Ct2 = class {
    constructor() {
      this._first = G2.Undefined;
      this._last = G2.Undefined;
      this._size = 0;
    }
    get size() {
      return this._size;
    }
    isEmpty() {
      return this._first === G2.Undefined;
    }
    clear() {
      let t3 = this._first;
      for (; t3 !== G2.Undefined; ) {
        let e3 = t3.next;
        t3.prev = G2.Undefined, t3.next = G2.Undefined, t3 = e3;
      }
      this._first = G2.Undefined, this._last = G2.Undefined, this._size = 0;
    }
    unshift(t3) {
      return this._insert(t3, false);
    }
    push(t3) {
      return this._insert(t3, true);
    }
    _insert(t3, e3) {
      let i3 = new G2(t3);
      if (this._first === G2.Undefined) this._first = i3, this._last = i3;
      else if (e3) {
        let n2 = this._last;
        this._last = i3, i3.prev = n2, n2.next = i3;
      } else {
        let n2 = this._first;
        this._first = i3, i3.next = n2, n2.prev = i3;
      }
      this._size += 1;
      let r3 = false;
      return () => {
        r3 || (r3 = true, this._remove(i3));
      };
    }
    shift() {
      if (this._first !== G2.Undefined) {
        let t3 = this._first.element;
        return this._remove(this._first), t3;
      }
    }
    pop() {
      if (this._last !== G2.Undefined) {
        let t3 = this._last.element;
        return this._remove(this._last), t3;
      }
    }
    _remove(t3) {
      if (t3.prev !== G2.Undefined && t3.next !== G2.Undefined) {
        let e3 = t3.prev;
        e3.next = t3.next, t3.next.prev = e3;
      } else t3.prev === G2.Undefined && t3.next === G2.Undefined ? (this._first = G2.Undefined, this._last = G2.Undefined) : t3.next === G2.Undefined ? (this._last = this._last.prev, this._last.next = G2.Undefined) : t3.prev === G2.Undefined && (this._first = this._first.next, this._first.prev = G2.Undefined);
      this._size -= 1;
    }
    *[Symbol.iterator]() {
      let t3 = this._first;
      for (; t3 !== G2.Undefined; ) yield t3.element, t3 = t3.next;
    }
  };
  var zl = globalThis.performance && typeof globalThis.performance.now == "function";
  var mr2 = class s8 {
    static create(t3) {
      return new s8(t3);
    }
    constructor(t3) {
      this._now = zl && t3 === false ? Date.now : globalThis.performance.now.bind(globalThis.performance), this._startTime = this._now(), this._stopTime = -1;
    }
    stop() {
      this._stopTime = this._now();
    }
    reset() {
      this._startTime = this._now(), this._stopTime = -1;
    }
    elapsed() {
      return this._stopTime !== -1 ? this._stopTime - this._startTime : this._now() - this._startTime;
    }
  };
  var Gl = false;
  var fo = false;
  var $l = false;
  var $2;
  ((Qe2) => {
    Qe2.None = () => D4.None;
    function t3(y3) {
      if ($l) {
        let { onDidAddListener: T2 } = y3, g4 = gi.create(), w3 = 0;
        y3.onDidAddListener = () => {
          ++w3 === 2 && (console.warn("snapshotted emitter LIKELY used public and SHOULD HAVE BEEN created with DisposableStore. snapshotted here"), g4.print()), T2?.();
        };
      }
    }
    function e3(y3, T2) {
      return d2(y3, () => {
      }, 0, void 0, true, void 0, T2);
    }
    Qe2.defer = e3;
    function i3(y3) {
      return (T2, g4 = null, w3) => {
        let E2 = false, x3;
        return x3 = y3((N2) => {
          if (!E2) return x3 ? x3.dispose() : E2 = true, T2.call(g4, N2);
        }, null, w3), E2 && x3.dispose(), x3;
      };
    }
    Qe2.once = i3;
    function r3(y3, T2, g4) {
      return h4((w3, E2 = null, x3) => y3((N2) => w3.call(E2, T2(N2)), null, x3), g4);
    }
    Qe2.map = r3;
    function n2(y3, T2, g4) {
      return h4((w3, E2 = null, x3) => y3((N2) => {
        T2(N2), w3.call(E2, N2);
      }, null, x3), g4);
    }
    Qe2.forEach = n2;
    function o5(y3, T2, g4) {
      return h4((w3, E2 = null, x3) => y3((N2) => T2(N2) && w3.call(E2, N2), null, x3), g4);
    }
    Qe2.filter = o5;
    function l3(y3) {
      return y3;
    }
    Qe2.signal = l3;
    function a7(...y3) {
      return (T2, g4 = null, w3) => {
        let E2 = ho(...y3.map((x3) => x3((N2) => T2.call(g4, N2))));
        return c3(E2, w3);
      };
    }
    Qe2.any = a7;
    function u3(y3, T2, g4, w3) {
      let E2 = g4;
      return r3(y3, (x3) => (E2 = T2(E2, x3), E2), w3);
    }
    Qe2.reduce = u3;
    function h4(y3, T2) {
      let g4, w3 = { onWillAddFirstListener() {
        g4 = y3(E2.fire, E2);
      }, onDidRemoveLastListener() {
        g4?.dispose();
      } };
      T2 || t3(w3);
      let E2 = new v3(w3);
      return T2?.add(E2), E2.event;
    }
    function c3(y3, T2) {
      return T2 instanceof Array ? T2.push(y3) : T2 && T2.add(y3), y3;
    }
    function d2(y3, T2, g4 = 100, w3 = false, E2 = false, x3, N2) {
      let Z2, te2, Oe2, ze2 = 0, le2, et2 = { leakWarningThreshold: x3, onWillAddFirstListener() {
        Z2 = y3((ht2) => {
          ze2++, te2 = T2(te2, ht2), w3 && !Oe2 && (me2.fire(te2), te2 = void 0), le2 = () => {
            let fi = te2;
            te2 = void 0, Oe2 = void 0, (!w3 || ze2 > 1) && me2.fire(fi), ze2 = 0;
          }, typeof g4 == "number" ? (clearTimeout(Oe2), Oe2 = setTimeout(le2, g4)) : Oe2 === void 0 && (Oe2 = 0, queueMicrotask(le2));
        });
      }, onWillRemoveListener() {
        E2 && ze2 > 0 && le2?.();
      }, onDidRemoveLastListener() {
        le2 = void 0, Z2.dispose();
      } };
      N2 || t3(et2);
      let me2 = new v3(et2);
      return N2?.add(me2), me2.event;
    }
    Qe2.debounce = d2;
    function _5(y3, T2 = 0, g4) {
      return Qe2.debounce(y3, (w3, E2) => w3 ? (w3.push(E2), w3) : [E2], T2, void 0, true, void 0, g4);
    }
    Qe2.accumulate = _5;
    function p3(y3, T2 = (w3, E2) => w3 === E2, g4) {
      let w3 = true, E2;
      return o5(y3, (x3) => {
        let N2 = w3 || !T2(x3, E2);
        return w3 = false, E2 = x3, N2;
      }, g4);
    }
    Qe2.latch = p3;
    function m3(y3, T2, g4) {
      return [Qe2.filter(y3, T2, g4), Qe2.filter(y3, (w3) => !T2(w3), g4)];
    }
    Qe2.split = m3;
    function f4(y3, T2 = false, g4 = [], w3) {
      let E2 = g4.slice(), x3 = y3((te2) => {
        E2 ? E2.push(te2) : Z2.fire(te2);
      });
      w3 && w3.add(x3);
      let N2 = () => {
        E2?.forEach((te2) => Z2.fire(te2)), E2 = null;
      }, Z2 = new v3({ onWillAddFirstListener() {
        x3 || (x3 = y3((te2) => Z2.fire(te2)), w3 && w3.add(x3));
      }, onDidAddFirstListener() {
        E2 && (T2 ? setTimeout(N2) : N2());
      }, onDidRemoveLastListener() {
        x3 && x3.dispose(), x3 = null;
      } });
      return w3 && w3.add(Z2), Z2.event;
    }
    Qe2.buffer = f4;
    function A3(y3, T2) {
      return (w3, E2, x3) => {
        let N2 = T2(new O4());
        return y3(function(Z2) {
          let te2 = N2.evaluate(Z2);
          te2 !== R && w3.call(E2, te2);
        }, void 0, x3);
      };
    }
    Qe2.chain = A3;
    let R = /* @__PURE__ */ Symbol("HaltChainable");
    class O4 {
      constructor() {
        this.steps = [];
      }
      map(T2) {
        return this.steps.push(T2), this;
      }
      forEach(T2) {
        return this.steps.push((g4) => (T2(g4), g4)), this;
      }
      filter(T2) {
        return this.steps.push((g4) => T2(g4) ? g4 : R), this;
      }
      reduce(T2, g4) {
        let w3 = g4;
        return this.steps.push((E2) => (w3 = T2(w3, E2), w3)), this;
      }
      latch(T2 = (g4, w3) => g4 === w3) {
        let g4 = true, w3;
        return this.steps.push((E2) => {
          let x3 = g4 || !T2(E2, w3);
          return g4 = false, w3 = E2, x3 ? E2 : R;
        }), this;
      }
      evaluate(T2) {
        for (let g4 of this.steps) if (T2 = g4(T2), T2 === R) break;
        return T2;
      }
    }
    function I2(y3, T2, g4 = (w3) => w3) {
      let w3 = (...Z2) => N2.fire(g4(...Z2)), E2 = () => y3.on(T2, w3), x3 = () => y3.removeListener(T2, w3), N2 = new v3({ onWillAddFirstListener: E2, onDidRemoveLastListener: x3 });
      return N2.event;
    }
    Qe2.fromNodeEventEmitter = I2;
    function k2(y3, T2, g4 = (w3) => w3) {
      let w3 = (...Z2) => N2.fire(g4(...Z2)), E2 = () => y3.addEventListener(T2, w3), x3 = () => y3.removeEventListener(T2, w3), N2 = new v3({ onWillAddFirstListener: E2, onDidRemoveLastListener: x3 });
      return N2.event;
    }
    Qe2.fromDOMEventEmitter = k2;
    function P3(y3) {
      return new Promise((T2) => i3(y3)(T2));
    }
    Qe2.toPromise = P3;
    function oe(y3) {
      let T2 = new v3();
      return y3.then((g4) => {
        T2.fire(g4);
      }, () => {
        T2.fire(void 0);
      }).finally(() => {
        T2.dispose();
      }), T2.event;
    }
    Qe2.fromPromise = oe;
    function Me2(y3, T2) {
      return y3((g4) => T2.fire(g4));
    }
    Qe2.forward = Me2;
    function Pe2(y3, T2, g4) {
      return T2(g4), y3((w3) => T2(w3));
    }
    Qe2.runAndSubscribe = Pe2;
    class Ke2 {
      constructor(T2, g4) {
        this._observable = T2;
        this._counter = 0;
        this._hasChanged = false;
        let w3 = { onWillAddFirstListener: () => {
          T2.addObserver(this);
        }, onDidRemoveLastListener: () => {
          T2.removeObserver(this);
        } };
        g4 || t3(w3), this.emitter = new v3(w3), g4 && g4.add(this.emitter);
      }
      beginUpdate(T2) {
        this._counter++;
      }
      handlePossibleChange(T2) {
      }
      handleChange(T2, g4) {
        this._hasChanged = true;
      }
      endUpdate(T2) {
        this._counter--, this._counter === 0 && (this._observable.reportChanges(), this._hasChanged && (this._hasChanged = false, this.emitter.fire(this._observable.get())));
      }
    }
    function di(y3, T2) {
      return new Ke2(y3, T2).emitter.event;
    }
    Qe2.fromObservable = di;
    function V3(y3) {
      return (T2, g4, w3) => {
        let E2 = 0, x3 = false, N2 = { beginUpdate() {
          E2++;
        }, endUpdate() {
          E2--, E2 === 0 && (y3.reportChanges(), x3 && (x3 = false, T2.call(g4)));
        }, handlePossibleChange() {
        }, handleChange() {
          x3 = true;
        } };
        y3.addObserver(N2), y3.reportChanges();
        let Z2 = { dispose() {
          y3.removeObserver(N2);
        } };
        return w3 instanceof Ee2 ? w3.add(Z2) : Array.isArray(w3) && w3.push(Z2), Z2;
      };
    }
    Qe2.fromObservableLight = V3;
  })($2 ||= {});
  var Mt2 = class Mt3 {
    constructor(t3) {
      this.listenerCount = 0;
      this.invocationCount = 0;
      this.elapsedOverall = 0;
      this.durations = [];
      this.name = `${t3}_${Mt3._idPool++}`, Mt3.all.add(this);
    }
    start(t3) {
      this._stopWatch = new mr2(), this.listenerCount = t3;
    }
    stop() {
      if (this._stopWatch) {
        let t3 = this._stopWatch.elapsed();
        this.durations.push(t3), this.elapsedOverall += t3, this.invocationCount += 1, this._stopWatch = void 0;
      }
    }
  };
  Mt2.all = /* @__PURE__ */ new Set(), Mt2._idPool = 0;
  var $n2 = Mt2;
  var po = -1;
  var br2 = class br3 {
    constructor(t3, e3, i3 = (br3._idPool++).toString(16).padStart(3, "0")) {
      this._errorHandler = t3;
      this.threshold = e3;
      this.name = i3;
      this._warnCountdown = 0;
    }
    dispose() {
      this._stacks?.clear();
    }
    check(t3, e3) {
      let i3 = this.threshold;
      if (i3 <= 0 || e3 < i3) return;
      this._stacks || (this._stacks = /* @__PURE__ */ new Map());
      let r3 = this._stacks.get(t3.value) || 0;
      if (this._stacks.set(t3.value, r3 + 1), this._warnCountdown -= 1, this._warnCountdown <= 0) {
        this._warnCountdown = i3 * 0.5;
        let [n2, o5] = this.getMostFrequentStack(), l3 = `[${this.name}] potential listener LEAK detected, having ${e3} listeners already. MOST frequent listener (${o5}):`;
        console.warn(l3), console.warn(n2);
        let a7 = new qn2(l3, n2);
        this._errorHandler(a7);
      }
      return () => {
        let n2 = this._stacks.get(t3.value) || 0;
        this._stacks.set(t3.value, n2 - 1);
      };
    }
    getMostFrequentStack() {
      if (!this._stacks) return;
      let t3, e3 = 0;
      for (let [i3, r3] of this._stacks) (!t3 || e3 < r3) && (t3 = [i3, r3], e3 = r3);
      return t3;
    }
  };
  br2._idPool = 1;
  var Vn2 = br2;
  var gi = class s9 {
    constructor(t3) {
      this.value = t3;
    }
    static create() {
      let t3 = new Error();
      return new s9(t3.stack ?? "");
    }
    print() {
      console.warn(this.value.split(`
`).slice(2).join(`
`));
    }
  };
  var qn2 = class extends Error {
    constructor(t3, e3) {
      super(t3), this.name = "ListenerLeakError", this.stack = e3;
    }
  };
  var Yn2 = class extends Error {
    constructor(t3, e3) {
      super(t3), this.name = "ListenerRefusalError", this.stack = e3;
    }
  };
  var Vl = 0;
  var Pt2 = class {
    constructor(t3) {
      this.value = t3;
      this.id = Vl++;
    }
  };
  var ql = 2;
  var Yl = (s17, t3) => {
    if (s17 instanceof Pt2) t3(s17);
    else for (let e3 = 0; e3 < s17.length; e3++) {
      let i3 = s17[e3];
      i3 && t3(i3);
    }
  };
  var _r;
  if (Gl) {
    let s17 = [];
    setInterval(() => {
      s17.length !== 0 && (console.warn("[LEAKING LISTENERS] GC'ed these listeners that were NOT yet disposed:"), console.warn(s17.join(`
`)), s17.length = 0);
    }, 3e3), _r = new FinalizationRegistry((t3) => {
      typeof t3 == "string" && s17.push(t3);
    });
  }
  var v3 = class {
    constructor(t3) {
      this._size = 0;
      this._options = t3, this._leakageMon = po > 0 || this._options?.leakWarningThreshold ? new Vn2(t3?.onListenerError ?? Lt2, this._options?.leakWarningThreshold ?? po) : void 0, this._perfMon = this._options?._profName ? new $n2(this._options._profName) : void 0, this._deliveryQueue = this._options?.deliveryQueue;
    }
    dispose() {
      if (!this._disposed) {
        if (this._disposed = true, this._deliveryQueue?.current === this && this._deliveryQueue.reset(), this._listeners) {
          if (fo) {
            let t3 = this._listeners;
            queueMicrotask(() => {
              Yl(t3, (e3) => e3.stack?.print());
            });
          }
          this._listeners = void 0, this._size = 0;
        }
        this._options?.onDidRemoveLastListener?.(), this._leakageMon?.dispose();
      }
    }
    get event() {
      return this._event ??= (t3, e3, i3) => {
        if (this._leakageMon && this._size > this._leakageMon.threshold ** 2) {
          let a7 = `[${this._leakageMon.name}] REFUSES to accept new listeners because it exceeded its threshold by far (${this._size} vs ${this._leakageMon.threshold})`;
          console.warn(a7);
          let u3 = this._leakageMon.getMostFrequentStack() ?? ["UNKNOWN stack", -1], h4 = new Yn2(`${a7}. HINT: Stack shows most frequent listener (${u3[1]}-times)`, u3[0]);
          return (this._options?.onListenerError || Lt2)(h4), D4.None;
        }
        if (this._disposed) return D4.None;
        e3 && (t3 = t3.bind(e3));
        let r3 = new Pt2(t3), n2, o5;
        this._leakageMon && this._size >= Math.ceil(this._leakageMon.threshold * 0.2) && (r3.stack = gi.create(), n2 = this._leakageMon.check(r3.stack, this._size + 1)), fo && (r3.stack = o5 ?? gi.create()), this._listeners ? this._listeners instanceof Pt2 ? (this._deliveryQueue ??= new jn2(), this._listeners = [this._listeners, r3]) : this._listeners.push(r3) : (this._options?.onWillAddFirstListener?.(this), this._listeners = r3, this._options?.onDidAddFirstListener?.(this)), this._size++;
        let l3 = C3(() => {
          _r?.unregister(l3), n2?.(), this._removeListener(r3);
        });
        if (i3 instanceof Ee2 ? i3.add(l3) : Array.isArray(i3) && i3.push(l3), _r) {
          let a7 = new Error().stack.split(`
`).slice(2, 3).join(`
`).trim(), u3 = /(file:|vscode-file:\/\/vscode-app)?(\/[^:]*:\d+:\d+)/.exec(a7);
          _r.register(l3, u3?.[2] ?? a7, l3);
        }
        return l3;
      }, this._event;
    }
    _removeListener(t3) {
      if (this._options?.onWillRemoveListener?.(this), !this._listeners) return;
      if (this._size === 1) {
        this._listeners = void 0, this._options?.onDidRemoveLastListener?.(this), this._size = 0;
        return;
      }
      let e3 = this._listeners, i3 = e3.indexOf(t3);
      if (i3 === -1) throw console.log("disposed?", this._disposed), console.log("size?", this._size), console.log("arr?", JSON.stringify(this._listeners)), new Error("Attempted to dispose unknown listener");
      this._size--, e3[i3] = void 0;
      let r3 = this._deliveryQueue.current === this;
      if (this._size * ql <= e3.length) {
        let n2 = 0;
        for (let o5 = 0; o5 < e3.length; o5++) e3[o5] ? e3[n2++] = e3[o5] : r3 && (this._deliveryQueue.end--, n2 < this._deliveryQueue.i && this._deliveryQueue.i--);
        e3.length = n2;
      }
    }
    _deliver(t3, e3) {
      if (!t3) return;
      let i3 = this._options?.onListenerError || Lt2;
      if (!i3) {
        t3.value(e3);
        return;
      }
      try {
        t3.value(e3);
      } catch (r3) {
        i3(r3);
      }
    }
    _deliverQueue(t3) {
      let e3 = t3.current._listeners;
      for (; t3.i < t3.end; ) this._deliver(e3[t3.i++], t3.value);
      t3.reset();
    }
    fire(t3) {
      if (this._deliveryQueue?.current && (this._deliverQueue(this._deliveryQueue), this._perfMon?.stop()), this._perfMon?.start(this._size), this._listeners) if (this._listeners instanceof Pt2) this._deliver(this._listeners, t3);
      else {
        let e3 = this._deliveryQueue;
        e3.enqueue(this, t3, this._listeners.length), this._deliverQueue(e3);
      }
      this._perfMon?.stop();
    }
    hasListeners() {
      return this._size > 0;
    }
  };
  var jn2 = class {
    constructor() {
      this.i = -1;
      this.end = 0;
    }
    enqueue(t3, e3, i3) {
      this.i = 0, this.end = i3, this.current = t3, this.value = e3;
    }
    reset() {
      this.i = this.end, this.current = void 0, this.value = void 0;
    }
  };
  var gr2 = class gr3 {
    constructor() {
      this.mapWindowIdToZoomLevel = /* @__PURE__ */ new Map();
      this._onDidChangeZoomLevel = new v3();
      this.onDidChangeZoomLevel = this._onDidChangeZoomLevel.event;
      this.mapWindowIdToZoomFactor = /* @__PURE__ */ new Map();
      this._onDidChangeFullscreen = new v3();
      this.onDidChangeFullscreen = this._onDidChangeFullscreen.event;
      this.mapWindowIdToFullScreen = /* @__PURE__ */ new Map();
    }
    getZoomLevel(t3) {
      return this.mapWindowIdToZoomLevel.get(this.getWindowId(t3)) ?? 0;
    }
    setZoomLevel(t3, e3) {
      if (this.getZoomLevel(e3) === t3) return;
      let i3 = this.getWindowId(e3);
      this.mapWindowIdToZoomLevel.set(i3, t3), this._onDidChangeZoomLevel.fire(i3);
    }
    getZoomFactor(t3) {
      return this.mapWindowIdToZoomFactor.get(this.getWindowId(t3)) ?? 1;
    }
    setZoomFactor(t3, e3) {
      this.mapWindowIdToZoomFactor.set(this.getWindowId(e3), t3);
    }
    setFullscreen(t3, e3) {
      if (this.isFullscreen(e3) === t3) return;
      let i3 = this.getWindowId(e3);
      this.mapWindowIdToFullScreen.set(i3, t3), this._onDidChangeFullscreen.fire(i3);
    }
    isFullscreen(t3) {
      return !!this.mapWindowIdToFullScreen.get(this.getWindowId(t3));
    }
    getWindowId(t3) {
      return t3.vscodeWindowId;
    }
  };
  gr2.INSTANCE = new gr2();
  var Si = gr2;
  function Xl(s17, t3, e3) {
    typeof t3 == "string" && (t3 = s17.matchMedia(t3)), t3.addEventListener("change", e3);
  }
  var Eu = Si.INSTANCE.onDidChangeZoomLevel;
  function mo(s17) {
    return Si.INSTANCE.getZoomFactor(s17);
  }
  var Tu = Si.INSTANCE.onDidChangeFullscreen;
  var Ot2 = typeof navigator == "object" ? navigator.userAgent : "";
  var Ei = Ot2.indexOf("Firefox") >= 0;
  var Bt2 = Ot2.indexOf("AppleWebKit") >= 0;
  var Ti = Ot2.indexOf("Chrome") >= 0;
  var Sr = !Ti && Ot2.indexOf("Safari") >= 0;
  var Iu = Ot2.indexOf("Electron/") >= 0;
  var yu = Ot2.indexOf("Android") >= 0;
  var vr = false;
  if (typeof fe2.matchMedia == "function") {
    let s17 = fe2.matchMedia("(display-mode: standalone) or (display-mode: window-controls-overlay)"), t3 = fe2.matchMedia("(display-mode: fullscreen)");
    vr = s17.matches, Xl(fe2, s17, ({ matches: e3 }) => {
      vr && t3.matches || (vr = e3);
    });
  }
  function _o() {
    return vr;
  }
  var Nt2 = "en";
  var yr = false;
  var xr2 = false;
  var Ii = false;
  var Zl = false;
  var vo = false;
  var go = false;
  var Jl = false;
  var Ql = false;
  var ea = false;
  var ta = false;
  var Tr;
  var Ir = Nt2;
  var bo = Nt2;
  var ia;
  var $e2;
  var Ve2 = globalThis;
  var xe2;
  typeof Ve2.vscode < "u" && typeof Ve2.vscode.process < "u" ? xe2 = Ve2.vscode.process : typeof process < "u" && typeof process?.versions?.node == "string" && (xe2 = process);
  var So = typeof xe2?.versions?.electron == "string";
  var ra = So && xe2?.type === "renderer";
  if (typeof xe2 == "object") {
    yr = xe2.platform === "win32", xr2 = xe2.platform === "darwin", Ii = xe2.platform === "linux", Zl = Ii && !!xe2.env.SNAP && !!xe2.env.SNAP_REVISION, Jl = So, ea = !!xe2.env.CI || !!xe2.env.BUILD_ARTIFACTSTAGINGDIRECTORY, Tr = Nt2, Ir = Nt2;
    let s17 = xe2.env.VSCODE_NLS_CONFIG;
    if (s17) try {
      let t3 = JSON.parse(s17);
      Tr = t3.userLocale, bo = t3.osLocale, Ir = t3.resolvedLanguage || Nt2, ia = t3.languagePack?.translationsConfigFile;
    } catch {
    }
    vo = true;
  } else typeof navigator == "object" && !ra ? ($e2 = navigator.userAgent, yr = $e2.indexOf("Windows") >= 0, xr2 = $e2.indexOf("Macintosh") >= 0, Ql = ($e2.indexOf("Macintosh") >= 0 || $e2.indexOf("iPad") >= 0 || $e2.indexOf("iPhone") >= 0) && !!navigator.maxTouchPoints && navigator.maxTouchPoints > 0, Ii = $e2.indexOf("Linux") >= 0, ta = $e2?.indexOf("Mobi") >= 0, go = true, Ir = globalThis._VSCODE_NLS_LANGUAGE || Nt2, Tr = navigator.language.toLowerCase(), bo = Tr) : console.error("Unable to resolve platform.");
  var Xn2 = 0;
  xr2 ? Xn2 = 1 : yr ? Xn2 = 3 : Ii && (Xn2 = 2);
  var wr = yr;
  var Te2 = xr2;
  var Zn2 = Ii;
  var Dr = vo;
  var na = go && typeof Ve2.importScripts == "function";
  var xu = na ? Ve2.origin : void 0;
  var Fe2 = $e2;
  var st2 = Ir;
  var sa;
  ((i3) => {
    function s17() {
      return st2;
    }
    i3.value = s17;
    function t3() {
      return st2.length === 2 ? st2 === "en" : st2.length >= 3 ? st2[0] === "e" && st2[1] === "n" && st2[2] === "-" : false;
    }
    i3.isDefaultVariant = t3;
    function e3() {
      return st2 === "en";
    }
    i3.isDefault = e3;
  })(sa ||= {});
  var oa = typeof Ve2.postMessage == "function" && !Ve2.importScripts;
  var Eo = (() => {
    if (oa) {
      let s17 = [];
      Ve2.addEventListener("message", (e3) => {
        if (e3.data && e3.data.vscodeScheduleAsyncWork) for (let i3 = 0, r3 = s17.length; i3 < r3; i3++) {
          let n2 = s17[i3];
          if (n2.id === e3.data.vscodeScheduleAsyncWork) {
            s17.splice(i3, 1), n2.callback();
            return;
          }
        }
      });
      let t3 = 0;
      return (e3) => {
        let i3 = ++t3;
        s17.push({ id: i3, callback: e3 }), Ve2.postMessage({ vscodeScheduleAsyncWork: i3 }, "*");
      };
    }
    return (s17) => setTimeout(s17);
  })();
  var la = !!(Fe2 && Fe2.indexOf("Chrome") >= 0);
  var wu = !!(Fe2 && Fe2.indexOf("Firefox") >= 0);
  var Du = !!(!la && Fe2 && Fe2.indexOf("Safari") >= 0);
  var Ru = !!(Fe2 && Fe2.indexOf("Edg/") >= 0);
  var Lu = !!(Fe2 && Fe2.indexOf("Android") >= 0);
  var ot2 = typeof navigator == "object" ? navigator : {};
  var aa = { clipboard: { writeText: Dr || document.queryCommandSupported && document.queryCommandSupported("copy") || !!(ot2 && ot2.clipboard && ot2.clipboard.writeText), readText: Dr || !!(ot2 && ot2.clipboard && ot2.clipboard.readText) }, keyboard: Dr || _o() ? 0 : ot2.keyboard || Sr ? 1 : 2, touch: "ontouchstart" in fe2 || ot2.maxTouchPoints > 0, pointerEvents: fe2.PointerEvent && ("ontouchstart" in fe2 || navigator.maxTouchPoints > 0) };
  var yi = class {
    constructor() {
      this._keyCodeToStr = [], this._strToKeyCode = /* @__PURE__ */ Object.create(null);
    }
    define(t3, e3) {
      this._keyCodeToStr[t3] = e3, this._strToKeyCode[e3.toLowerCase()] = t3;
    }
    keyCodeToStr(t3) {
      return this._keyCodeToStr[t3];
    }
    strToKeyCode(t3) {
      return this._strToKeyCode[t3.toLowerCase()] || 0;
    }
  };
  var Jn2 = new yi();
  var To = new yi();
  var Io = new yi();
  var yo = new Array(230);
  var Qn2;
  ((o5) => {
    function s17(l3) {
      return Jn2.keyCodeToStr(l3);
    }
    o5.toString = s17;
    function t3(l3) {
      return Jn2.strToKeyCode(l3);
    }
    o5.fromString = t3;
    function e3(l3) {
      return To.keyCodeToStr(l3);
    }
    o5.toUserSettingsUS = e3;
    function i3(l3) {
      return Io.keyCodeToStr(l3);
    }
    o5.toUserSettingsGeneral = i3;
    function r3(l3) {
      return To.strToKeyCode(l3) || Io.strToKeyCode(l3);
    }
    o5.fromUserSettings = r3;
    function n2(l3) {
      if (l3 >= 98 && l3 <= 113) return null;
      switch (l3) {
        case 16:
          return "Up";
        case 18:
          return "Down";
        case 15:
          return "Left";
        case 17:
          return "Right";
      }
      return Jn2.keyCodeToStr(l3);
    }
    o5.toElectronAccelerator = n2;
  })(Qn2 ||= {});
  var Rr = class s10 {
    constructor(t3, e3, i3, r3, n2) {
      this.ctrlKey = t3;
      this.shiftKey = e3;
      this.altKey = i3;
      this.metaKey = r3;
      this.keyCode = n2;
    }
    equals(t3) {
      return t3 instanceof s10 && this.ctrlKey === t3.ctrlKey && this.shiftKey === t3.shiftKey && this.altKey === t3.altKey && this.metaKey === t3.metaKey && this.keyCode === t3.keyCode;
    }
    getHashCode() {
      let t3 = this.ctrlKey ? "1" : "0", e3 = this.shiftKey ? "1" : "0", i3 = this.altKey ? "1" : "0", r3 = this.metaKey ? "1" : "0";
      return `K${t3}${e3}${i3}${r3}${this.keyCode}`;
    }
    isModifierKey() {
      return this.keyCode === 0 || this.keyCode === 5 || this.keyCode === 57 || this.keyCode === 6 || this.keyCode === 4;
    }
    toKeybinding() {
      return new es([this]);
    }
    isDuplicateModifierCase() {
      return this.ctrlKey && this.keyCode === 5 || this.shiftKey && this.keyCode === 4 || this.altKey && this.keyCode === 6 || this.metaKey && this.keyCode === 57;
    }
  };
  var es = class {
    constructor(t3) {
      if (t3.length === 0) throw eo("chords");
      this.chords = t3;
    }
    getHashCode() {
      let t3 = "";
      for (let e3 = 0, i3 = this.chords.length; e3 < i3; e3++) e3 !== 0 && (t3 += ";"), t3 += this.chords[e3].getHashCode();
      return t3;
    }
    equals(t3) {
      if (t3 === null || this.chords.length !== t3.chords.length) return false;
      for (let e3 = 0; e3 < this.chords.length; e3++) if (!this.chords[e3].equals(t3.chords[e3])) return false;
      return true;
    }
  };
  function ca(s17) {
    if (s17.charCode) {
      let e3 = String.fromCharCode(s17.charCode).toUpperCase();
      return Qn2.fromString(e3);
    }
    let t3 = s17.keyCode;
    if (t3 === 3) return 7;
    if (Ei) switch (t3) {
      case 59:
        return 85;
      case 60:
        if (Zn2) return 97;
        break;
      case 61:
        return 86;
      case 107:
        return 109;
      case 109:
        return 111;
      case 173:
        return 88;
      case 224:
        if (Te2) return 57;
        break;
    }
    else if (Bt2) {
      if (Te2 && t3 === 93) return 57;
      if (!Te2 && t3 === 92) return 57;
    }
    return yo[t3] || 0;
  }
  var ua = Te2 ? 256 : 2048;
  var ha = 512;
  var da = 1024;
  var fa = Te2 ? 2048 : 256;
  var ft2 = class {
    constructor(t3) {
      this._standardKeyboardEventBrand = true;
      let e3 = t3;
      this.browserEvent = e3, this.target = e3.target, this.ctrlKey = e3.ctrlKey, this.shiftKey = e3.shiftKey, this.altKey = e3.altKey, this.metaKey = e3.metaKey, this.altGraphKey = e3.getModifierState?.("AltGraph"), this.keyCode = ca(e3), this.code = e3.code, this.ctrlKey = this.ctrlKey || this.keyCode === 5, this.altKey = this.altKey || this.keyCode === 6, this.shiftKey = this.shiftKey || this.keyCode === 4, this.metaKey = this.metaKey || this.keyCode === 57, this._asKeybinding = this._computeKeybinding(), this._asKeyCodeChord = this._computeKeyCodeChord();
    }
    preventDefault() {
      this.browserEvent && this.browserEvent.preventDefault && this.browserEvent.preventDefault();
    }
    stopPropagation() {
      this.browserEvent && this.browserEvent.stopPropagation && this.browserEvent.stopPropagation();
    }
    toKeyCodeChord() {
      return this._asKeyCodeChord;
    }
    equals(t3) {
      return this._asKeybinding === t3;
    }
    _computeKeybinding() {
      let t3 = 0;
      this.keyCode !== 5 && this.keyCode !== 4 && this.keyCode !== 6 && this.keyCode !== 57 && (t3 = this.keyCode);
      let e3 = 0;
      return this.ctrlKey && (e3 |= ua), this.altKey && (e3 |= ha), this.shiftKey && (e3 |= da), this.metaKey && (e3 |= fa), e3 |= t3, e3;
    }
    _computeKeyCodeChord() {
      let t3 = 0;
      return this.keyCode !== 5 && this.keyCode !== 4 && this.keyCode !== 6 && this.keyCode !== 57 && (t3 = this.keyCode), new Rr(this.ctrlKey, this.shiftKey, this.altKey, this.metaKey, t3);
    }
  };
  var wo = /* @__PURE__ */ new WeakMap();
  function pa(s17) {
    if (!s17.parent || s17.parent === s17) return null;
    try {
      let t3 = s17.location, e3 = s17.parent.location;
      if (t3.origin !== "null" && e3.origin !== "null" && t3.origin !== e3.origin) return null;
    } catch {
      return null;
    }
    return s17.parent;
  }
  var Lr = class {
    static getSameOriginWindowChain(t3) {
      let e3 = wo.get(t3);
      if (!e3) {
        e3 = [], wo.set(t3, e3);
        let i3 = t3, r3;
        do
          r3 = pa(i3), r3 ? e3.push({ window: new WeakRef(i3), iframeElement: i3.frameElement || null }) : e3.push({ window: new WeakRef(i3), iframeElement: null }), i3 = r3;
        while (i3);
      }
      return e3.slice(0);
    }
    static getPositionOfChildWindowRelativeToAncestorWindow(t3, e3) {
      if (!e3 || t3 === e3) return { top: 0, left: 0 };
      let i3 = 0, r3 = 0, n2 = this.getSameOriginWindowChain(t3);
      for (let o5 of n2) {
        let l3 = o5.window.deref();
        if (i3 += l3?.scrollY ?? 0, r3 += l3?.scrollX ?? 0, l3 === e3 || !o5.iframeElement) break;
        let a7 = o5.iframeElement.getBoundingClientRect();
        i3 += a7.top, r3 += a7.left;
      }
      return { top: i3, left: r3 };
    }
  };
  var qe2 = class {
    constructor(t3, e3) {
      this.timestamp = Date.now(), this.browserEvent = e3, this.leftButton = e3.button === 0, this.middleButton = e3.button === 1, this.rightButton = e3.button === 2, this.buttons = e3.buttons, this.target = e3.target, this.detail = e3.detail || 1, e3.type === "dblclick" && (this.detail = 2), this.ctrlKey = e3.ctrlKey, this.shiftKey = e3.shiftKey, this.altKey = e3.altKey, this.metaKey = e3.metaKey, typeof e3.pageX == "number" ? (this.posx = e3.pageX, this.posy = e3.pageY) : (this.posx = e3.clientX + this.target.ownerDocument.body.scrollLeft + this.target.ownerDocument.documentElement.scrollLeft, this.posy = e3.clientY + this.target.ownerDocument.body.scrollTop + this.target.ownerDocument.documentElement.scrollTop);
      let i3 = Lr.getPositionOfChildWindowRelativeToAncestorWindow(t3, e3.view);
      this.posx -= i3.left, this.posy -= i3.top;
    }
    preventDefault() {
      this.browserEvent.preventDefault();
    }
    stopPropagation() {
      this.browserEvent.stopPropagation();
    }
  };
  var xi = class {
    constructor(t3, e3 = 0, i3 = 0) {
      this.browserEvent = t3 || null, this.target = t3 ? t3.target || t3.targetNode || t3.srcElement : null, this.deltaY = i3, this.deltaX = e3;
      let r3 = false;
      if (Ti) {
        let n2 = navigator.userAgent.match(/Chrome\/(\d+)/);
        r3 = (n2 ? parseInt(n2[1]) : 123) <= 122;
      }
      if (t3) {
        let n2 = t3, o5 = t3, l3 = t3.view?.devicePixelRatio || 1;
        if (typeof n2.wheelDeltaY < "u") r3 ? this.deltaY = n2.wheelDeltaY / (120 * l3) : this.deltaY = n2.wheelDeltaY / 120;
        else if (typeof o5.VERTICAL_AXIS < "u" && o5.axis === o5.VERTICAL_AXIS) this.deltaY = -o5.detail / 3;
        else if (t3.type === "wheel") {
          let a7 = t3;
          a7.deltaMode === a7.DOM_DELTA_LINE ? Ei && !Te2 ? this.deltaY = -t3.deltaY / 3 : this.deltaY = -t3.deltaY : this.deltaY = -t3.deltaY / 40;
        }
        if (typeof n2.wheelDeltaX < "u") Sr && wr ? this.deltaX = -(n2.wheelDeltaX / 120) : r3 ? this.deltaX = n2.wheelDeltaX / (120 * l3) : this.deltaX = n2.wheelDeltaX / 120;
        else if (typeof o5.HORIZONTAL_AXIS < "u" && o5.axis === o5.HORIZONTAL_AXIS) this.deltaX = -t3.detail / 3;
        else if (t3.type === "wheel") {
          let a7 = t3;
          a7.deltaMode === a7.DOM_DELTA_LINE ? Ei && !Te2 ? this.deltaX = -t3.deltaX / 3 : this.deltaX = -t3.deltaX : this.deltaX = -t3.deltaX / 40;
        }
        this.deltaY === 0 && this.deltaX === 0 && t3.wheelDelta && (r3 ? this.deltaY = t3.wheelDelta / (120 * l3) : this.deltaY = t3.wheelDelta / 120);
      }
    }
    preventDefault() {
      this.browserEvent?.preventDefault();
    }
    stopPropagation() {
      this.browserEvent?.stopPropagation();
    }
  };
  var Do = Object.freeze(function(s17, t3) {
    let e3 = setTimeout(s17.bind(t3), 0);
    return { dispose() {
      clearTimeout(e3);
    } };
  });
  var ma;
  ((i3) => {
    function s17(r3) {
      return r3 === i3.None || r3 === i3.Cancelled || r3 instanceof ts ? true : !r3 || typeof r3 != "object" ? false : typeof r3.isCancellationRequested == "boolean" && typeof r3.onCancellationRequested == "function";
    }
    i3.isCancellationToken = s17, i3.None = Object.freeze({ isCancellationRequested: false, onCancellationRequested: $2.None }), i3.Cancelled = Object.freeze({ isCancellationRequested: true, onCancellationRequested: Do });
  })(ma ||= {});
  var ts = class {
    constructor() {
      this._isCancelled = false;
      this._emitter = null;
    }
    cancel() {
      this._isCancelled || (this._isCancelled = true, this._emitter && (this._emitter.fire(void 0), this.dispose()));
    }
    get isCancellationRequested() {
      return this._isCancelled;
    }
    get onCancellationRequested() {
      return this._isCancelled ? Do : (this._emitter || (this._emitter = new v3()), this._emitter.event);
    }
    dispose() {
      this._emitter && (this._emitter.dispose(), this._emitter = null);
    }
  };
  var Ye2 = class {
    constructor(t3, e3) {
      this._isDisposed = false;
      this._token = -1, typeof t3 == "function" && typeof e3 == "number" && this.setIfNotSet(t3, e3);
    }
    dispose() {
      this.cancel(), this._isDisposed = true;
    }
    cancel() {
      this._token !== -1 && (clearTimeout(this._token), this._token = -1);
    }
    cancelAndSet(t3, e3) {
      if (this._isDisposed) throw new Rt2("Calling 'cancelAndSet' on a disposed TimeoutTimer");
      this.cancel(), this._token = setTimeout(() => {
        this._token = -1, t3();
      }, e3);
    }
    setIfNotSet(t3, e3) {
      if (this._isDisposed) throw new Rt2("Calling 'setIfNotSet' on a disposed TimeoutTimer");
      this._token === -1 && (this._token = setTimeout(() => {
        this._token = -1, t3();
      }, e3));
    }
  };
  var kr2 = class {
    constructor() {
      this.disposable = void 0;
      this.isDisposed = false;
    }
    cancel() {
      this.disposable?.dispose(), this.disposable = void 0;
    }
    cancelAndSet(t3, e3, i3 = globalThis) {
      if (this.isDisposed) throw new Rt2("Calling 'cancelAndSet' on a disposed IntervalTimer");
      this.cancel();
      let r3 = i3.setInterval(() => {
        t3();
      }, e3);
      this.disposable = C3(() => {
        i3.clearInterval(r3), this.disposable = void 0;
      });
    }
    dispose() {
      this.cancel(), this.isDisposed = true;
    }
  };
  var ba;
  var Ar;
  (function() {
    typeof globalThis.requestIdleCallback != "function" || typeof globalThis.cancelIdleCallback != "function" ? Ar = (s17, t3) => {
      Eo(() => {
        if (e3) return;
        let i3 = Date.now() + 15;
        t3(Object.freeze({ didTimeout: true, timeRemaining() {
          return Math.max(0, i3 - Date.now());
        } }));
      });
      let e3 = false;
      return { dispose() {
        e3 || (e3 = true);
      } };
    } : Ar = (s17, t3, e3) => {
      let i3 = s17.requestIdleCallback(t3, typeof e3 == "number" ? { timeout: e3 } : void 0), r3 = false;
      return { dispose() {
        r3 || (r3 = true, s17.cancelIdleCallback(i3));
      } };
    }, ba = (s17) => Ar(globalThis, s17);
  })();
  var va;
  ((e3) => {
    async function s17(i3) {
      let r3, n2 = await Promise.all(i3.map((o5) => o5.then((l3) => l3, (l3) => {
        r3 || (r3 = l3);
      })));
      if (typeof r3 < "u") throw r3;
      return n2;
    }
    e3.settled = s17;
    function t3(i3) {
      return new Promise(async (r3, n2) => {
        try {
          await i3(r3, n2);
        } catch (o5) {
          n2(o5);
        }
      });
    }
    e3.withAsyncBody = t3;
  })(va ||= {});
  var _e2 = class _e3 {
    static fromArray(t3) {
      return new _e3((e3) => {
        e3.emitMany(t3);
      });
    }
    static fromPromise(t3) {
      return new _e3(async (e3) => {
        e3.emitMany(await t3);
      });
    }
    static fromPromises(t3) {
      return new _e3(async (e3) => {
        await Promise.all(t3.map(async (i3) => e3.emitOne(await i3)));
      });
    }
    static merge(t3) {
      return new _e3(async (e3) => {
        await Promise.all(t3.map(async (i3) => {
          for await (let r3 of i3) e3.emitOne(r3);
        }));
      });
    }
    constructor(t3, e3) {
      this._state = 0, this._results = [], this._error = null, this._onReturn = e3, this._onStateChanged = new v3(), queueMicrotask(async () => {
        let i3 = { emitOne: (r3) => this.emitOne(r3), emitMany: (r3) => this.emitMany(r3), reject: (r3) => this.reject(r3) };
        try {
          await Promise.resolve(t3(i3)), this.resolve();
        } catch (r3) {
          this.reject(r3);
        } finally {
          i3.emitOne = void 0, i3.emitMany = void 0, i3.reject = void 0;
        }
      });
    }
    [Symbol.asyncIterator]() {
      let t3 = 0;
      return { next: async () => {
        do {
          if (this._state === 2) throw this._error;
          if (t3 < this._results.length) return { done: false, value: this._results[t3++] };
          if (this._state === 1) return { done: true, value: void 0 };
          await $2.toPromise(this._onStateChanged.event);
        } while (true);
      }, return: async () => (this._onReturn?.(), { done: true, value: void 0 }) };
    }
    static map(t3, e3) {
      return new _e3(async (i3) => {
        for await (let r3 of t3) i3.emitOne(e3(r3));
      });
    }
    map(t3) {
      return _e3.map(this, t3);
    }
    static filter(t3, e3) {
      return new _e3(async (i3) => {
        for await (let r3 of t3) e3(r3) && i3.emitOne(r3);
      });
    }
    filter(t3) {
      return _e3.filter(this, t3);
    }
    static coalesce(t3) {
      return _e3.filter(t3, (e3) => !!e3);
    }
    coalesce() {
      return _e3.coalesce(this);
    }
    static async toPromise(t3) {
      let e3 = [];
      for await (let i3 of t3) e3.push(i3);
      return e3;
    }
    toPromise() {
      return _e3.toPromise(this);
    }
    emitOne(t3) {
      this._state === 0 && (this._results.push(t3), this._onStateChanged.fire());
    }
    emitMany(t3) {
      this._state === 0 && (this._results = this._results.concat(t3), this._onStateChanged.fire());
    }
    resolve() {
      this._state === 0 && (this._state = 1, this._onStateChanged.fire());
    }
    reject(t3) {
      this._state === 0 && (this._state = 2, this._error = t3, this._onStateChanged.fire());
    }
  };
  _e2.EMPTY = _e2.fromArray([]);
  function Lo(s17) {
    return 55296 <= s17 && s17 <= 56319;
  }
  function is(s17) {
    return 56320 <= s17 && s17 <= 57343;
  }
  function Ao(s17, t3) {
    return (s17 - 55296 << 10) + (t3 - 56320) + 65536;
  }
  function Mo(s17) {
    return ns(s17, 0);
  }
  function ns(s17, t3) {
    switch (typeof s17) {
      case "object":
        return s17 === null ? je2(349, t3) : Array.isArray(s17) ? Ea(s17, t3) : Ta(s17, t3);
      case "string":
        return Po(s17, t3);
      case "boolean":
        return Sa(s17, t3);
      case "number":
        return je2(s17, t3);
      case "undefined":
        return je2(937, t3);
      default:
        return je2(617, t3);
    }
  }
  function je2(s17, t3) {
    return (t3 << 5) - t3 + s17 | 0;
  }
  function Sa(s17, t3) {
    return je2(s17 ? 433 : 863, t3);
  }
  function Po(s17, t3) {
    t3 = je2(149417, t3);
    for (let e3 = 0, i3 = s17.length; e3 < i3; e3++) t3 = je2(s17.charCodeAt(e3), t3);
    return t3;
  }
  function Ea(s17, t3) {
    return t3 = je2(104579, t3), s17.reduce((e3, i3) => ns(i3, e3), t3);
  }
  function Ta(s17, t3) {
    return t3 = je2(181387, t3), Object.keys(s17).sort().reduce((e3, i3) => (e3 = Po(i3, e3), ns(s17[i3], e3)), t3);
  }
  function rs(s17, t3, e3 = 32) {
    let i3 = e3 - t3, r3 = ~((1 << i3) - 1);
    return (s17 << t3 | (r3 & s17) >>> i3) >>> 0;
  }
  function ko(s17, t3 = 0, e3 = s17.byteLength, i3 = 0) {
    for (let r3 = 0; r3 < e3; r3++) s17[t3 + r3] = i3;
  }
  function Ia(s17, t3, e3 = "0") {
    for (; s17.length < t3; ) s17 = e3 + s17;
    return s17;
  }
  function wi(s17, t3 = 32) {
    return s17 instanceof ArrayBuffer ? Array.from(new Uint8Array(s17)).map((e3) => e3.toString(16).padStart(2, "0")).join("") : Ia((s17 >>> 0).toString(16), t3 / 4);
  }
  var Cr = class Cr2 {
    constructor() {
      this._h0 = 1732584193;
      this._h1 = 4023233417;
      this._h2 = 2562383102;
      this._h3 = 271733878;
      this._h4 = 3285377520;
      this._buff = new Uint8Array(67), this._buffDV = new DataView(this._buff.buffer), this._buffLen = 0, this._totalLen = 0, this._leftoverHighSurrogate = 0, this._finished = false;
    }
    update(t3) {
      let e3 = t3.length;
      if (e3 === 0) return;
      let i3 = this._buff, r3 = this._buffLen, n2 = this._leftoverHighSurrogate, o5, l3;
      for (n2 !== 0 ? (o5 = n2, l3 = -1, n2 = 0) : (o5 = t3.charCodeAt(0), l3 = 0); ; ) {
        let a7 = o5;
        if (Lo(o5)) if (l3 + 1 < e3) {
          let u3 = t3.charCodeAt(l3 + 1);
          is(u3) ? (l3++, a7 = Ao(o5, u3)) : a7 = 65533;
        } else {
          n2 = o5;
          break;
        }
        else is(o5) && (a7 = 65533);
        if (r3 = this._push(i3, r3, a7), l3++, l3 < e3) o5 = t3.charCodeAt(l3);
        else break;
      }
      this._buffLen = r3, this._leftoverHighSurrogate = n2;
    }
    _push(t3, e3, i3) {
      return i3 < 128 ? t3[e3++] = i3 : i3 < 2048 ? (t3[e3++] = 192 | (i3 & 1984) >>> 6, t3[e3++] = 128 | (i3 & 63) >>> 0) : i3 < 65536 ? (t3[e3++] = 224 | (i3 & 61440) >>> 12, t3[e3++] = 128 | (i3 & 4032) >>> 6, t3[e3++] = 128 | (i3 & 63) >>> 0) : (t3[e3++] = 240 | (i3 & 1835008) >>> 18, t3[e3++] = 128 | (i3 & 258048) >>> 12, t3[e3++] = 128 | (i3 & 4032) >>> 6, t3[e3++] = 128 | (i3 & 63) >>> 0), e3 >= 64 && (this._step(), e3 -= 64, this._totalLen += 64, t3[0] = t3[64], t3[1] = t3[65], t3[2] = t3[66]), e3;
    }
    digest() {
      return this._finished || (this._finished = true, this._leftoverHighSurrogate && (this._leftoverHighSurrogate = 0, this._buffLen = this._push(this._buff, this._buffLen, 65533)), this._totalLen += this._buffLen, this._wrapUp()), wi(this._h0) + wi(this._h1) + wi(this._h2) + wi(this._h3) + wi(this._h4);
    }
    _wrapUp() {
      this._buff[this._buffLen++] = 128, ko(this._buff, this._buffLen), this._buffLen > 56 && (this._step(), ko(this._buff));
      let t3 = 8 * this._totalLen;
      this._buffDV.setUint32(56, Math.floor(t3 / 4294967296), false), this._buffDV.setUint32(60, t3 % 4294967296, false), this._step();
    }
    _step() {
      let t3 = Cr2._bigBlock32, e3 = this._buffDV;
      for (let c3 = 0; c3 < 64; c3 += 4) t3.setUint32(c3, e3.getUint32(c3, false), false);
      for (let c3 = 64; c3 < 320; c3 += 4) t3.setUint32(c3, rs(t3.getUint32(c3 - 12, false) ^ t3.getUint32(c3 - 32, false) ^ t3.getUint32(c3 - 56, false) ^ t3.getUint32(c3 - 64, false), 1), false);
      let i3 = this._h0, r3 = this._h1, n2 = this._h2, o5 = this._h3, l3 = this._h4, a7, u3, h4;
      for (let c3 = 0; c3 < 80; c3++) c3 < 20 ? (a7 = r3 & n2 | ~r3 & o5, u3 = 1518500249) : c3 < 40 ? (a7 = r3 ^ n2 ^ o5, u3 = 1859775393) : c3 < 60 ? (a7 = r3 & n2 | r3 & o5 | n2 & o5, u3 = 2400959708) : (a7 = r3 ^ n2 ^ o5, u3 = 3395469782), h4 = rs(i3, 5) + a7 + l3 + u3 + t3.getUint32(c3 * 4, false) & 4294967295, l3 = o5, o5 = n2, n2 = rs(r3, 30), r3 = i3, i3 = h4;
      this._h0 = this._h0 + i3 & 4294967295, this._h1 = this._h1 + r3 & 4294967295, this._h2 = this._h2 + n2 & 4294967295, this._h3 = this._h3 + o5 & 4294967295, this._h4 = this._h4 + l3 & 4294967295;
    }
  };
  Cr._bigBlock32 = new DataView(new ArrayBuffer(320));
  var { registerWindow: Bh, getWindow: be, getDocument: Nh, getWindows: Fh, getWindowsCount: Hh, getWindowId: Oo, getWindowById: Wh, hasWindow: Uh, onDidRegisterWindow: No, onWillUnregisterWindow: Kh, onDidUnregisterWindow: zh } = (function() {
    let s17 = /* @__PURE__ */ new Map();
    fe2;
    let t3 = { window: fe2, disposables: new Ee2() };
    s17.set(fe2.vscodeWindowId, t3);
    let e3 = new v3(), i3 = new v3(), r3 = new v3();
    function n2(o5, l3) {
      return (typeof o5 == "number" ? s17.get(o5) : void 0) ?? (l3 ? t3 : void 0);
    }
    return { onDidRegisterWindow: e3.event, onWillUnregisterWindow: r3.event, onDidUnregisterWindow: i3.event, registerWindow(o5) {
      if (s17.has(o5.vscodeWindowId)) return D4.None;
      let l3 = new Ee2(), a7 = { window: o5, disposables: l3.add(new Ee2()) };
      return s17.set(o5.vscodeWindowId, a7), l3.add(C3(() => {
        s17.delete(o5.vscodeWindowId), i3.fire(o5);
      })), l3.add(L2(o5, Y2.BEFORE_UNLOAD, () => {
        r3.fire(o5);
      })), e3.fire(a7), l3;
    }, getWindows() {
      return s17.values();
    }, getWindowsCount() {
      return s17.size;
    }, getWindowId(o5) {
      return o5.vscodeWindowId;
    }, hasWindow(o5) {
      return s17.has(o5);
    }, getWindowById: n2, getWindow(o5) {
      let l3 = o5;
      if (l3?.ownerDocument?.defaultView) return l3.ownerDocument.defaultView.window;
      let a7 = o5;
      return a7?.view ? a7.view.window : fe2;
    }, getDocument(o5) {
      return be(o5).document;
    } };
  })();
  var ss = class {
    constructor(t3, e3, i3, r3) {
      this._node = t3, this._type = e3, this._handler = i3, this._options = r3 || false, this._node.addEventListener(this._type, this._handler, this._options);
    }
    dispose() {
      this._handler && (this._node.removeEventListener(this._type, this._handler, this._options), this._node = null, this._handler = null);
    }
  };
  function L2(s17, t3, e3, i3) {
    return new ss(s17, t3, e3, i3);
  }
  function ya(s17, t3) {
    return function(e3) {
      return t3(new qe2(s17, e3));
    };
  }
  function xa(s17) {
    return function(t3) {
      return s17(new ft2(t3));
    };
  }
  var os = function(t3, e3, i3, r3) {
    let n2 = i3;
    return e3 === "click" || e3 === "mousedown" || e3 === "contextmenu" ? n2 = ya(be(t3), i3) : (e3 === "keydown" || e3 === "keypress" || e3 === "keyup") && (n2 = xa(i3)), L2(t3, e3, n2, r3);
  };
  var wa;
  var mt;
  var Mr = class extends kr2 {
    constructor(t3) {
      super(), this.defaultTarget = t3 && be(t3);
    }
    cancelAndSet(t3, e3, i3) {
      return super.cancelAndSet(t3, e3, i3 ?? this.defaultTarget);
    }
  };
  var Di = class {
    constructor(t3, e3 = 0) {
      this._runner = t3, this.priority = e3, this._canceled = false;
    }
    dispose() {
      this._canceled = true;
    }
    execute() {
      if (!this._canceled) try {
        this._runner();
      } catch (t3) {
        Lt2(t3);
      }
    }
    static sort(t3, e3) {
      return e3.priority - t3.priority;
    }
  };
  (function() {
    let s17 = /* @__PURE__ */ new Map(), t3 = /* @__PURE__ */ new Map(), e3 = /* @__PURE__ */ new Map(), i3 = /* @__PURE__ */ new Map(), r3 = (n2) => {
      e3.set(n2, false);
      let o5 = s17.get(n2) ?? [];
      for (t3.set(n2, o5), s17.set(n2, []), i3.set(n2, true); o5.length > 0; ) o5.sort(Di.sort), o5.shift().execute();
      i3.set(n2, false);
    };
    mt = (n2, o5, l3 = 0) => {
      let a7 = Oo(n2), u3 = new Di(o5, l3), h4 = s17.get(a7);
      return h4 || (h4 = [], s17.set(a7, h4)), h4.push(u3), e3.get(a7) || (e3.set(a7, true), n2.requestAnimationFrame(() => r3(a7))), u3;
    }, wa = (n2, o5, l3) => {
      let a7 = Oo(n2);
      if (i3.get(a7)) {
        let u3 = new Di(o5, l3), h4 = t3.get(a7);
        return h4 || (h4 = [], t3.set(a7, h4)), h4.push(u3), u3;
      } else return mt(n2, o5, l3);
    };
  })();
  var pt2 = class pt3 {
    constructor(t3, e3) {
      this.width = t3;
      this.height = e3;
    }
    with(t3 = this.width, e3 = this.height) {
      return t3 !== this.width || e3 !== this.height ? new pt3(t3, e3) : this;
    }
    static is(t3) {
      return typeof t3 == "object" && typeof t3.height == "number" && typeof t3.width == "number";
    }
    static lift(t3) {
      return t3 instanceof pt3 ? t3 : new pt3(t3.width, t3.height);
    }
    static equals(t3, e3) {
      return t3 === e3 ? true : !t3 || !e3 ? false : t3.width === e3.width && t3.height === e3.height;
    }
  };
  pt2.None = new pt2(0, 0);
  function Fo(s17) {
    let t3 = s17.getBoundingClientRect(), e3 = be(s17);
    return { left: t3.left + e3.scrollX, top: t3.top + e3.scrollY, width: t3.width, height: t3.height };
  }
  var Gh = new class {
    constructor() {
      this.mutationObservers = /* @__PURE__ */ new Map();
    }
    observe(s17, t3, e3) {
      let i3 = this.mutationObservers.get(s17);
      i3 || (i3 = /* @__PURE__ */ new Map(), this.mutationObservers.set(s17, i3));
      let r3 = Mo(e3), n2 = i3.get(r3);
      if (n2) n2.users += 1;
      else {
        let o5 = new v3(), l3 = new MutationObserver((u3) => o5.fire(u3));
        l3.observe(s17, e3);
        let a7 = n2 = { users: 1, observer: l3, onDidMutate: o5.event };
        t3.add(C3(() => {
          a7.users -= 1, a7.users === 0 && (o5.dispose(), l3.disconnect(), i3?.delete(r3), i3?.size === 0 && this.mutationObservers.delete(s17));
        })), i3.set(r3, n2);
      }
      return n2.onDidMutate;
    }
  }();
  var Y2 = { CLICK: "click", AUXCLICK: "auxclick", DBLCLICK: "dblclick", MOUSE_UP: "mouseup", MOUSE_DOWN: "mousedown", MOUSE_OVER: "mouseover", MOUSE_MOVE: "mousemove", MOUSE_OUT: "mouseout", MOUSE_ENTER: "mouseenter", MOUSE_LEAVE: "mouseleave", MOUSE_WHEEL: "wheel", POINTER_UP: "pointerup", POINTER_DOWN: "pointerdown", POINTER_MOVE: "pointermove", POINTER_LEAVE: "pointerleave", CONTEXT_MENU: "contextmenu", WHEEL: "wheel", KEY_DOWN: "keydown", KEY_PRESS: "keypress", KEY_UP: "keyup", LOAD: "load", BEFORE_UNLOAD: "beforeunload", UNLOAD: "unload", PAGE_SHOW: "pageshow", PAGE_HIDE: "pagehide", PASTE: "paste", ABORT: "abort", ERROR: "error", RESIZE: "resize", SCROLL: "scroll", FULLSCREEN_CHANGE: "fullscreenchange", WK_FULLSCREEN_CHANGE: "webkitfullscreenchange", SELECT: "select", CHANGE: "change", SUBMIT: "submit", RESET: "reset", FOCUS: "focus", FOCUS_IN: "focusin", FOCUS_OUT: "focusout", BLUR: "blur", INPUT: "input", STORAGE: "storage", DRAG_START: "dragstart", DRAG: "drag", DRAG_ENTER: "dragenter", DRAG_LEAVE: "dragleave", DRAG_OVER: "dragover", DROP: "drop", DRAG_END: "dragend", ANIMATION_START: Bt2 ? "webkitAnimationStart" : "animationstart", ANIMATION_END: Bt2 ? "webkitAnimationEnd" : "animationend", ANIMATION_ITERATION: Bt2 ? "webkitAnimationIteration" : "animationiteration" };
  var Da = /([\w\-]+)?(#([\w\-]+))?((\.([\w\-]+))*)/;
  function Ho(s17, t3, e3, ...i3) {
    let r3 = Da.exec(t3);
    if (!r3) throw new Error("Bad use of emmet");
    let n2 = r3[1] || "div", o5;
    return s17 !== "http://www.w3.org/1999/xhtml" ? o5 = document.createElementNS(s17, n2) : o5 = document.createElement(n2), r3[3] && (o5.id = r3[3]), r3[4] && (o5.className = r3[4].replace(/\./g, " ").trim()), e3 && Object.entries(e3).forEach(([l3, a7]) => {
      typeof a7 > "u" || (/^on\w+$/.test(l3) ? o5[l3] = a7 : l3 === "selected" ? a7 && o5.setAttribute(l3, "true") : o5.setAttribute(l3, a7));
    }), o5.append(...i3), o5;
  }
  function Ra(s17, t3, ...e3) {
    return Ho("http://www.w3.org/1999/xhtml", s17, t3, ...e3);
  }
  Ra.SVG = function(s17, t3, ...e3) {
    return Ho("http://www.w3.org/2000/svg", s17, t3, ...e3);
  };
  var ls = class {
    constructor(t3) {
      this.domNode = t3;
      this._maxWidth = "";
      this._width = "";
      this._height = "";
      this._top = "";
      this._left = "";
      this._bottom = "";
      this._right = "";
      this._paddingTop = "";
      this._paddingLeft = "";
      this._paddingBottom = "";
      this._paddingRight = "";
      this._fontFamily = "";
      this._fontWeight = "";
      this._fontSize = "";
      this._fontStyle = "";
      this._fontFeatureSettings = "";
      this._fontVariationSettings = "";
      this._textDecoration = "";
      this._lineHeight = "";
      this._letterSpacing = "";
      this._className = "";
      this._display = "";
      this._position = "";
      this._visibility = "";
      this._color = "";
      this._backgroundColor = "";
      this._layerHint = false;
      this._contain = "none";
      this._boxShadow = "";
    }
    setMaxWidth(t3) {
      let e3 = Ie(t3);
      this._maxWidth !== e3 && (this._maxWidth = e3, this.domNode.style.maxWidth = this._maxWidth);
    }
    setWidth(t3) {
      let e3 = Ie(t3);
      this._width !== e3 && (this._width = e3, this.domNode.style.width = this._width);
    }
    setHeight(t3) {
      let e3 = Ie(t3);
      this._height !== e3 && (this._height = e3, this.domNode.style.height = this._height);
    }
    setTop(t3) {
      let e3 = Ie(t3);
      this._top !== e3 && (this._top = e3, this.domNode.style.top = this._top);
    }
    setLeft(t3) {
      let e3 = Ie(t3);
      this._left !== e3 && (this._left = e3, this.domNode.style.left = this._left);
    }
    setBottom(t3) {
      let e3 = Ie(t3);
      this._bottom !== e3 && (this._bottom = e3, this.domNode.style.bottom = this._bottom);
    }
    setRight(t3) {
      let e3 = Ie(t3);
      this._right !== e3 && (this._right = e3, this.domNode.style.right = this._right);
    }
    setPaddingTop(t3) {
      let e3 = Ie(t3);
      this._paddingTop !== e3 && (this._paddingTop = e3, this.domNode.style.paddingTop = this._paddingTop);
    }
    setPaddingLeft(t3) {
      let e3 = Ie(t3);
      this._paddingLeft !== e3 && (this._paddingLeft = e3, this.domNode.style.paddingLeft = this._paddingLeft);
    }
    setPaddingBottom(t3) {
      let e3 = Ie(t3);
      this._paddingBottom !== e3 && (this._paddingBottom = e3, this.domNode.style.paddingBottom = this._paddingBottom);
    }
    setPaddingRight(t3) {
      let e3 = Ie(t3);
      this._paddingRight !== e3 && (this._paddingRight = e3, this.domNode.style.paddingRight = this._paddingRight);
    }
    setFontFamily(t3) {
      this._fontFamily !== t3 && (this._fontFamily = t3, this.domNode.style.fontFamily = this._fontFamily);
    }
    setFontWeight(t3) {
      this._fontWeight !== t3 && (this._fontWeight = t3, this.domNode.style.fontWeight = this._fontWeight);
    }
    setFontSize(t3) {
      let e3 = Ie(t3);
      this._fontSize !== e3 && (this._fontSize = e3, this.domNode.style.fontSize = this._fontSize);
    }
    setFontStyle(t3) {
      this._fontStyle !== t3 && (this._fontStyle = t3, this.domNode.style.fontStyle = this._fontStyle);
    }
    setFontFeatureSettings(t3) {
      this._fontFeatureSettings !== t3 && (this._fontFeatureSettings = t3, this.domNode.style.fontFeatureSettings = this._fontFeatureSettings);
    }
    setFontVariationSettings(t3) {
      this._fontVariationSettings !== t3 && (this._fontVariationSettings = t3, this.domNode.style.fontVariationSettings = this._fontVariationSettings);
    }
    setTextDecoration(t3) {
      this._textDecoration !== t3 && (this._textDecoration = t3, this.domNode.style.textDecoration = this._textDecoration);
    }
    setLineHeight(t3) {
      let e3 = Ie(t3);
      this._lineHeight !== e3 && (this._lineHeight = e3, this.domNode.style.lineHeight = this._lineHeight);
    }
    setLetterSpacing(t3) {
      let e3 = Ie(t3);
      this._letterSpacing !== e3 && (this._letterSpacing = e3, this.domNode.style.letterSpacing = this._letterSpacing);
    }
    setClassName(t3) {
      this._className !== t3 && (this._className = t3, this.domNode.className = this._className);
    }
    toggleClassName(t3, e3) {
      this.domNode.classList.toggle(t3, e3), this._className = this.domNode.className;
    }
    setDisplay(t3) {
      this._display !== t3 && (this._display = t3, this.domNode.style.display = this._display);
    }
    setPosition(t3) {
      this._position !== t3 && (this._position = t3, this.domNode.style.position = this._position);
    }
    setVisibility(t3) {
      this._visibility !== t3 && (this._visibility = t3, this.domNode.style.visibility = this._visibility);
    }
    setColor(t3) {
      this._color !== t3 && (this._color = t3, this.domNode.style.color = this._color);
    }
    setBackgroundColor(t3) {
      this._backgroundColor !== t3 && (this._backgroundColor = t3, this.domNode.style.backgroundColor = this._backgroundColor);
    }
    setLayerHinting(t3) {
      this._layerHint !== t3 && (this._layerHint = t3, this.domNode.style.transform = this._layerHint ? "translate3d(0px, 0px, 0px)" : "");
    }
    setBoxShadow(t3) {
      this._boxShadow !== t3 && (this._boxShadow = t3, this.domNode.style.boxShadow = t3);
    }
    setContain(t3) {
      this._contain !== t3 && (this._contain = t3, this.domNode.style.contain = this._contain);
    }
    setAttribute(t3, e3) {
      this.domNode.setAttribute(t3, e3);
    }
    removeAttribute(t3) {
      this.domNode.removeAttribute(t3);
    }
    appendChild(t3) {
      this.domNode.appendChild(t3.domNode);
    }
    removeChild(t3) {
      this.domNode.removeChild(t3.domNode);
    }
  };
  function Ie(s17) {
    return typeof s17 == "number" ? `${s17}px` : s17;
  }
  function _t2(s17) {
    return new ls(s17);
  }
  var Wt2 = class {
    constructor() {
      this._hooks = new Ee2();
      this._pointerMoveCallback = null;
      this._onStopCallback = null;
    }
    dispose() {
      this.stopMonitoring(false), this._hooks.dispose();
    }
    stopMonitoring(t3, e3) {
      if (!this.isMonitoring()) return;
      this._hooks.clear(), this._pointerMoveCallback = null;
      let i3 = this._onStopCallback;
      this._onStopCallback = null, t3 && i3 && i3(e3);
    }
    isMonitoring() {
      return !!this._pointerMoveCallback;
    }
    startMonitoring(t3, e3, i3, r3, n2) {
      this.isMonitoring() && this.stopMonitoring(false), this._pointerMoveCallback = r3, this._onStopCallback = n2;
      let o5 = t3;
      try {
        t3.setPointerCapture(e3), this._hooks.add(C3(() => {
          try {
            t3.releasePointerCapture(e3);
          } catch {
          }
        }));
      } catch {
        o5 = be(t3);
      }
      this._hooks.add(L2(o5, Y2.POINTER_MOVE, (l3) => {
        if (l3.buttons !== i3) {
          this.stopMonitoring(true);
          return;
        }
        l3.preventDefault(), this._pointerMoveCallback(l3);
      })), this._hooks.add(L2(o5, Y2.POINTER_UP, (l3) => this.stopMonitoring(true)));
    }
  };
  function Wo(s17, t3, e3) {
    let i3 = null, r3 = null;
    if (typeof e3.value == "function" ? (i3 = "value", r3 = e3.value, r3.length !== 0 && console.warn("Memoize should only be used in functions with zero parameters")) : typeof e3.get == "function" && (i3 = "get", r3 = e3.get), !r3) throw new Error("not supported");
    let n2 = `$memoize$${t3}`;
    e3[i3] = function(...o5) {
      return this.hasOwnProperty(n2) || Object.defineProperty(this, n2, { configurable: false, enumerable: false, writable: false, value: r3.apply(this, o5) }), this[n2];
    };
  }
  var He2;
  ((n2) => (n2.Tap = "-xterm-gesturetap", n2.Change = "-xterm-gesturechange", n2.Start = "-xterm-gesturestart", n2.End = "-xterm-gesturesend", n2.Contextmenu = "-xterm-gesturecontextmenu"))(He2 ||= {});
  var Q2 = class Q3 extends D4 {
    constructor() {
      super();
      this.dispatched = false;
      this.targets = new Ct2();
      this.ignoreTargets = new Ct2();
      this.activeTouches = {}, this.handle = null, this._lastSetTapCountTime = 0, this._register($2.runAndSubscribe(No, ({ window: e3, disposables: i3 }) => {
        i3.add(L2(e3.document, "touchstart", (r3) => this.onTouchStart(r3), { passive: false })), i3.add(L2(e3.document, "touchend", (r3) => this.onTouchEnd(e3, r3))), i3.add(L2(e3.document, "touchmove", (r3) => this.onTouchMove(r3), { passive: false }));
      }, { window: fe2, disposables: this._store }));
    }
    static addTarget(e3) {
      if (!Q3.isTouchDevice()) return D4.None;
      Q3.INSTANCE || (Q3.INSTANCE = Gn2(new Q3()));
      let i3 = Q3.INSTANCE.targets.push(e3);
      return C3(i3);
    }
    static ignoreTarget(e3) {
      if (!Q3.isTouchDevice()) return D4.None;
      Q3.INSTANCE || (Q3.INSTANCE = Gn2(new Q3()));
      let i3 = Q3.INSTANCE.ignoreTargets.push(e3);
      return C3(i3);
    }
    static isTouchDevice() {
      return "ontouchstart" in fe2 || navigator.maxTouchPoints > 0;
    }
    dispose() {
      this.handle && (this.handle.dispose(), this.handle = null), super.dispose();
    }
    onTouchStart(e3) {
      let i3 = Date.now();
      this.handle && (this.handle.dispose(), this.handle = null);
      for (let r3 = 0, n2 = e3.targetTouches.length; r3 < n2; r3++) {
        let o5 = e3.targetTouches.item(r3);
        this.activeTouches[o5.identifier] = { id: o5.identifier, initialTarget: o5.target, initialTimeStamp: i3, initialPageX: o5.pageX, initialPageY: o5.pageY, rollingTimestamps: [i3], rollingPageX: [o5.pageX], rollingPageY: [o5.pageY] };
        let l3 = this.newGestureEvent(He2.Start, o5.target);
        l3.pageX = o5.pageX, l3.pageY = o5.pageY, this.dispatchEvent(l3);
      }
      this.dispatched && (e3.preventDefault(), e3.stopPropagation(), this.dispatched = false);
    }
    onTouchEnd(e3, i3) {
      let r3 = Date.now(), n2 = Object.keys(this.activeTouches).length;
      for (let o5 = 0, l3 = i3.changedTouches.length; o5 < l3; o5++) {
        let a7 = i3.changedTouches.item(o5);
        if (!this.activeTouches.hasOwnProperty(String(a7.identifier))) {
          console.warn("move of an UNKNOWN touch", a7);
          continue;
        }
        let u3 = this.activeTouches[a7.identifier], h4 = Date.now() - u3.initialTimeStamp;
        if (h4 < Q3.HOLD_DELAY && Math.abs(u3.initialPageX - Se(u3.rollingPageX)) < 30 && Math.abs(u3.initialPageY - Se(u3.rollingPageY)) < 30) {
          let c3 = this.newGestureEvent(He2.Tap, u3.initialTarget);
          c3.pageX = Se(u3.rollingPageX), c3.pageY = Se(u3.rollingPageY), this.dispatchEvent(c3);
        } else if (h4 >= Q3.HOLD_DELAY && Math.abs(u3.initialPageX - Se(u3.rollingPageX)) < 30 && Math.abs(u3.initialPageY - Se(u3.rollingPageY)) < 30) {
          let c3 = this.newGestureEvent(He2.Contextmenu, u3.initialTarget);
          c3.pageX = Se(u3.rollingPageX), c3.pageY = Se(u3.rollingPageY), this.dispatchEvent(c3);
        } else if (n2 === 1) {
          let c3 = Se(u3.rollingPageX), d2 = Se(u3.rollingPageY), _5 = Se(u3.rollingTimestamps) - u3.rollingTimestamps[0], p3 = c3 - u3.rollingPageX[0], m3 = d2 - u3.rollingPageY[0], f4 = [...this.targets].filter((A3) => u3.initialTarget instanceof Node && A3.contains(u3.initialTarget));
          this.inertia(e3, f4, r3, Math.abs(p3) / _5, p3 > 0 ? 1 : -1, c3, Math.abs(m3) / _5, m3 > 0 ? 1 : -1, d2);
        }
        this.dispatchEvent(this.newGestureEvent(He2.End, u3.initialTarget)), delete this.activeTouches[a7.identifier];
      }
      this.dispatched && (i3.preventDefault(), i3.stopPropagation(), this.dispatched = false);
    }
    newGestureEvent(e3, i3) {
      let r3 = document.createEvent("CustomEvent");
      return r3.initEvent(e3, false, true), r3.initialTarget = i3, r3.tapCount = 0, r3;
    }
    dispatchEvent(e3) {
      if (e3.type === He2.Tap) {
        let i3 = (/* @__PURE__ */ new Date()).getTime(), r3 = 0;
        i3 - this._lastSetTapCountTime > Q3.CLEAR_TAP_COUNT_TIME ? r3 = 1 : r3 = 2, this._lastSetTapCountTime = i3, e3.tapCount = r3;
      } else (e3.type === He2.Change || e3.type === He2.Contextmenu) && (this._lastSetTapCountTime = 0);
      if (e3.initialTarget instanceof Node) {
        for (let r3 of this.ignoreTargets) if (r3.contains(e3.initialTarget)) return;
        let i3 = [];
        for (let r3 of this.targets) if (r3.contains(e3.initialTarget)) {
          let n2 = 0, o5 = e3.initialTarget;
          for (; o5 && o5 !== r3; ) n2++, o5 = o5.parentElement;
          i3.push([n2, r3]);
        }
        i3.sort((r3, n2) => r3[0] - n2[0]);
        for (let [r3, n2] of i3) n2.dispatchEvent(e3), this.dispatched = true;
      }
    }
    inertia(e3, i3, r3, n2, o5, l3, a7, u3, h4) {
      this.handle = mt(e3, () => {
        let c3 = Date.now(), d2 = c3 - r3, _5 = 0, p3 = 0, m3 = true;
        n2 += Q3.SCROLL_FRICTION * d2, a7 += Q3.SCROLL_FRICTION * d2, n2 > 0 && (m3 = false, _5 = o5 * n2 * d2), a7 > 0 && (m3 = false, p3 = u3 * a7 * d2);
        let f4 = this.newGestureEvent(He2.Change);
        f4.translationX = _5, f4.translationY = p3, i3.forEach((A3) => A3.dispatchEvent(f4)), m3 || this.inertia(e3, i3, c3, n2, o5, l3 + _5, a7, u3, h4 + p3);
      });
    }
    onTouchMove(e3) {
      let i3 = Date.now();
      for (let r3 = 0, n2 = e3.changedTouches.length; r3 < n2; r3++) {
        let o5 = e3.changedTouches.item(r3);
        if (!this.activeTouches.hasOwnProperty(String(o5.identifier))) {
          console.warn("end of an UNKNOWN touch", o5);
          continue;
        }
        let l3 = this.activeTouches[o5.identifier], a7 = this.newGestureEvent(He2.Change, l3.initialTarget);
        a7.translationX = o5.pageX - Se(l3.rollingPageX), a7.translationY = o5.pageY - Se(l3.rollingPageY), a7.pageX = o5.pageX, a7.pageY = o5.pageY, this.dispatchEvent(a7), l3.rollingPageX.length > 3 && (l3.rollingPageX.shift(), l3.rollingPageY.shift(), l3.rollingTimestamps.shift()), l3.rollingPageX.push(o5.pageX), l3.rollingPageY.push(o5.pageY), l3.rollingTimestamps.push(i3);
      }
      this.dispatched && (e3.preventDefault(), e3.stopPropagation(), this.dispatched = false);
    }
  };
  Q2.SCROLL_FRICTION = -5e-3, Q2.HOLD_DELAY = 700, Q2.CLEAR_TAP_COUNT_TIME = 400, M([Wo], Q2, "isTouchDevice", 1);
  var Pr = Q2;
  var lt2 = class extends D4 {
    onclick(t3, e3) {
      this._register(L2(t3, Y2.CLICK, (i3) => e3(new qe2(be(t3), i3))));
    }
    onmousedown(t3, e3) {
      this._register(L2(t3, Y2.MOUSE_DOWN, (i3) => e3(new qe2(be(t3), i3))));
    }
    onmouseover(t3, e3) {
      this._register(L2(t3, Y2.MOUSE_OVER, (i3) => e3(new qe2(be(t3), i3))));
    }
    onmouseleave(t3, e3) {
      this._register(L2(t3, Y2.MOUSE_LEAVE, (i3) => e3(new qe2(be(t3), i3))));
    }
    onkeydown(t3, e3) {
      this._register(L2(t3, Y2.KEY_DOWN, (i3) => e3(new ft2(i3))));
    }
    onkeyup(t3, e3) {
      this._register(L2(t3, Y2.KEY_UP, (i3) => e3(new ft2(i3))));
    }
    oninput(t3, e3) {
      this._register(L2(t3, Y2.INPUT, e3));
    }
    onblur(t3, e3) {
      this._register(L2(t3, Y2.BLUR, e3));
    }
    onfocus(t3, e3) {
      this._register(L2(t3, Y2.FOCUS, e3));
    }
    onchange(t3, e3) {
      this._register(L2(t3, Y2.CHANGE, e3));
    }
    ignoreGesture(t3) {
      return Pr.ignoreTarget(t3);
    }
  };
  var Uo = 11;
  var Or = class extends lt2 {
    constructor(t3) {
      super(), this._onActivate = t3.onActivate, this.bgDomNode = document.createElement("div"), this.bgDomNode.className = "arrow-background", this.bgDomNode.style.position = "absolute", this.bgDomNode.style.width = t3.bgWidth + "px", this.bgDomNode.style.height = t3.bgHeight + "px", typeof t3.top < "u" && (this.bgDomNode.style.top = "0px"), typeof t3.left < "u" && (this.bgDomNode.style.left = "0px"), typeof t3.bottom < "u" && (this.bgDomNode.style.bottom = "0px"), typeof t3.right < "u" && (this.bgDomNode.style.right = "0px"), this.domNode = document.createElement("div"), this.domNode.className = t3.className, this.domNode.style.position = "absolute", this.domNode.style.width = Uo + "px", this.domNode.style.height = Uo + "px", typeof t3.top < "u" && (this.domNode.style.top = t3.top + "px"), typeof t3.left < "u" && (this.domNode.style.left = t3.left + "px"), typeof t3.bottom < "u" && (this.domNode.style.bottom = t3.bottom + "px"), typeof t3.right < "u" && (this.domNode.style.right = t3.right + "px"), this._pointerMoveMonitor = this._register(new Wt2()), this._register(os(this.bgDomNode, Y2.POINTER_DOWN, (e3) => this._arrowPointerDown(e3))), this._register(os(this.domNode, Y2.POINTER_DOWN, (e3) => this._arrowPointerDown(e3))), this._pointerdownRepeatTimer = this._register(new Mr()), this._pointerdownScheduleRepeatTimer = this._register(new Ye2());
    }
    _arrowPointerDown(t3) {
      if (!t3.target || !(t3.target instanceof Element)) return;
      let e3 = () => {
        this._pointerdownRepeatTimer.cancelAndSet(() => this._onActivate(), 1e3 / 24, be(t3));
      };
      this._onActivate(), this._pointerdownRepeatTimer.cancel(), this._pointerdownScheduleRepeatTimer.cancelAndSet(e3, 200), this._pointerMoveMonitor.startMonitoring(t3.target, t3.pointerId, t3.buttons, (i3) => {
      }, () => {
        this._pointerdownRepeatTimer.cancel(), this._pointerdownScheduleRepeatTimer.cancel();
      }), t3.preventDefault();
    }
  };
  var cs2 = class s11 {
    constructor(t3, e3, i3, r3, n2, o5, l3) {
      this._forceIntegerValues = t3;
      this._scrollStateBrand = void 0;
      this._forceIntegerValues && (e3 = e3 | 0, i3 = i3 | 0, r3 = r3 | 0, n2 = n2 | 0, o5 = o5 | 0, l3 = l3 | 0), this.rawScrollLeft = r3, this.rawScrollTop = l3, e3 < 0 && (e3 = 0), r3 + e3 > i3 && (r3 = i3 - e3), r3 < 0 && (r3 = 0), n2 < 0 && (n2 = 0), l3 + n2 > o5 && (l3 = o5 - n2), l3 < 0 && (l3 = 0), this.width = e3, this.scrollWidth = i3, this.scrollLeft = r3, this.height = n2, this.scrollHeight = o5, this.scrollTop = l3;
    }
    equals(t3) {
      return this.rawScrollLeft === t3.rawScrollLeft && this.rawScrollTop === t3.rawScrollTop && this.width === t3.width && this.scrollWidth === t3.scrollWidth && this.scrollLeft === t3.scrollLeft && this.height === t3.height && this.scrollHeight === t3.scrollHeight && this.scrollTop === t3.scrollTop;
    }
    withScrollDimensions(t3, e3) {
      return new s11(this._forceIntegerValues, typeof t3.width < "u" ? t3.width : this.width, typeof t3.scrollWidth < "u" ? t3.scrollWidth : this.scrollWidth, e3 ? this.rawScrollLeft : this.scrollLeft, typeof t3.height < "u" ? t3.height : this.height, typeof t3.scrollHeight < "u" ? t3.scrollHeight : this.scrollHeight, e3 ? this.rawScrollTop : this.scrollTop);
    }
    withScrollPosition(t3) {
      return new s11(this._forceIntegerValues, this.width, this.scrollWidth, typeof t3.scrollLeft < "u" ? t3.scrollLeft : this.rawScrollLeft, this.height, this.scrollHeight, typeof t3.scrollTop < "u" ? t3.scrollTop : this.rawScrollTop);
    }
    createScrollEvent(t3, e3) {
      let i3 = this.width !== t3.width, r3 = this.scrollWidth !== t3.scrollWidth, n2 = this.scrollLeft !== t3.scrollLeft, o5 = this.height !== t3.height, l3 = this.scrollHeight !== t3.scrollHeight, a7 = this.scrollTop !== t3.scrollTop;
      return { inSmoothScrolling: e3, oldWidth: t3.width, oldScrollWidth: t3.scrollWidth, oldScrollLeft: t3.scrollLeft, width: this.width, scrollWidth: this.scrollWidth, scrollLeft: this.scrollLeft, oldHeight: t3.height, oldScrollHeight: t3.scrollHeight, oldScrollTop: t3.scrollTop, height: this.height, scrollHeight: this.scrollHeight, scrollTop: this.scrollTop, widthChanged: i3, scrollWidthChanged: r3, scrollLeftChanged: n2, heightChanged: o5, scrollHeightChanged: l3, scrollTopChanged: a7 };
    }
  };
  var Ri = class extends D4 {
    constructor(e3) {
      super();
      this._scrollableBrand = void 0;
      this._onScroll = this._register(new v3());
      this.onScroll = this._onScroll.event;
      this._smoothScrollDuration = e3.smoothScrollDuration, this._scheduleAtNextAnimationFrame = e3.scheduleAtNextAnimationFrame, this._state = new cs2(e3.forceIntegerValues, 0, 0, 0, 0, 0, 0), this._smoothScrolling = null;
    }
    dispose() {
      this._smoothScrolling && (this._smoothScrolling.dispose(), this._smoothScrolling = null), super.dispose();
    }
    setSmoothScrollDuration(e3) {
      this._smoothScrollDuration = e3;
    }
    validateScrollPosition(e3) {
      return this._state.withScrollPosition(e3);
    }
    getScrollDimensions() {
      return this._state;
    }
    setScrollDimensions(e3, i3) {
      let r3 = this._state.withScrollDimensions(e3, i3);
      this._setState(r3, !!this._smoothScrolling), this._smoothScrolling?.acceptScrollDimensions(this._state);
    }
    getFutureScrollPosition() {
      return this._smoothScrolling ? this._smoothScrolling.to : this._state;
    }
    getCurrentScrollPosition() {
      return this._state;
    }
    setScrollPositionNow(e3) {
      let i3 = this._state.withScrollPosition(e3);
      this._smoothScrolling && (this._smoothScrolling.dispose(), this._smoothScrolling = null), this._setState(i3, false);
    }
    setScrollPositionSmooth(e3, i3) {
      if (this._smoothScrollDuration === 0) return this.setScrollPositionNow(e3);
      if (this._smoothScrolling) {
        e3 = { scrollLeft: typeof e3.scrollLeft > "u" ? this._smoothScrolling.to.scrollLeft : e3.scrollLeft, scrollTop: typeof e3.scrollTop > "u" ? this._smoothScrolling.to.scrollTop : e3.scrollTop };
        let r3 = this._state.withScrollPosition(e3);
        if (this._smoothScrolling.to.scrollLeft === r3.scrollLeft && this._smoothScrolling.to.scrollTop === r3.scrollTop) return;
        let n2;
        i3 ? n2 = new Nr(this._smoothScrolling.from, r3, this._smoothScrolling.startTime, this._smoothScrolling.duration) : n2 = this._smoothScrolling.combine(this._state, r3, this._smoothScrollDuration), this._smoothScrolling.dispose(), this._smoothScrolling = n2;
      } else {
        let r3 = this._state.withScrollPosition(e3);
        this._smoothScrolling = Nr.start(this._state, r3, this._smoothScrollDuration);
      }
      this._smoothScrolling.animationFrameDisposable = this._scheduleAtNextAnimationFrame(() => {
        this._smoothScrolling && (this._smoothScrolling.animationFrameDisposable = null, this._performSmoothScrolling());
      });
    }
    hasPendingScrollAnimation() {
      return !!this._smoothScrolling;
    }
    _performSmoothScrolling() {
      if (!this._smoothScrolling) return;
      let e3 = this._smoothScrolling.tick(), i3 = this._state.withScrollPosition(e3);
      if (this._setState(i3, true), !!this._smoothScrolling) {
        if (e3.isDone) {
          this._smoothScrolling.dispose(), this._smoothScrolling = null;
          return;
        }
        this._smoothScrolling.animationFrameDisposable = this._scheduleAtNextAnimationFrame(() => {
          this._smoothScrolling && (this._smoothScrolling.animationFrameDisposable = null, this._performSmoothScrolling());
        });
      }
    }
    _setState(e3, i3) {
      let r3 = this._state;
      r3.equals(e3) || (this._state = e3, this._onScroll.fire(this._state.createScrollEvent(r3, i3)));
    }
  };
  var Br = class {
    constructor(t3, e3, i3) {
      this.scrollLeft = t3, this.scrollTop = e3, this.isDone = i3;
    }
  };
  function as(s17, t3) {
    let e3 = t3 - s17;
    return function(i3) {
      return s17 + e3 * ka(i3);
    };
  }
  function La(s17, t3, e3) {
    return function(i3) {
      return i3 < e3 ? s17(i3 / e3) : t3((i3 - e3) / (1 - e3));
    };
  }
  var Nr = class s12 {
    constructor(t3, e3, i3, r3) {
      this.from = t3, this.to = e3, this.duration = r3, this.startTime = i3, this.animationFrameDisposable = null, this._initAnimations();
    }
    _initAnimations() {
      this.scrollLeft = this._initAnimation(this.from.scrollLeft, this.to.scrollLeft, this.to.width), this.scrollTop = this._initAnimation(this.from.scrollTop, this.to.scrollTop, this.to.height);
    }
    _initAnimation(t3, e3, i3) {
      if (Math.abs(t3 - e3) > 2.5 * i3) {
        let n2, o5;
        return t3 < e3 ? (n2 = t3 + 0.75 * i3, o5 = e3 - 0.75 * i3) : (n2 = t3 - 0.75 * i3, o5 = e3 + 0.75 * i3), La(as(t3, n2), as(o5, e3), 0.33);
      }
      return as(t3, e3);
    }
    dispose() {
      this.animationFrameDisposable !== null && (this.animationFrameDisposable.dispose(), this.animationFrameDisposable = null);
    }
    acceptScrollDimensions(t3) {
      this.to = t3.withScrollPosition(this.to), this._initAnimations();
    }
    tick() {
      return this._tick(Date.now());
    }
    _tick(t3) {
      let e3 = (t3 - this.startTime) / this.duration;
      if (e3 < 1) {
        let i3 = this.scrollLeft(e3), r3 = this.scrollTop(e3);
        return new Br(i3, r3, false);
      }
      return new Br(this.to.scrollLeft, this.to.scrollTop, true);
    }
    combine(t3, e3, i3) {
      return s12.start(t3, e3, i3);
    }
    static start(t3, e3, i3) {
      i3 = i3 + 10;
      let r3 = Date.now() - 10;
      return new s12(t3, e3, r3, i3);
    }
  };
  function Aa(s17) {
    return Math.pow(s17, 3);
  }
  function ka(s17) {
    return 1 - Aa(1 - s17);
  }
  var Fr = class extends D4 {
    constructor(t3, e3, i3) {
      super(), this._visibility = t3, this._visibleClassName = e3, this._invisibleClassName = i3, this._domNode = null, this._isVisible = false, this._isNeeded = false, this._rawShouldBeVisible = false, this._shouldBeVisible = false, this._revealTimer = this._register(new Ye2());
    }
    setVisibility(t3) {
      this._visibility !== t3 && (this._visibility = t3, this._updateShouldBeVisible());
    }
    setShouldBeVisible(t3) {
      this._rawShouldBeVisible = t3, this._updateShouldBeVisible();
    }
    _applyVisibilitySetting() {
      return this._visibility === 2 ? false : this._visibility === 3 ? true : this._rawShouldBeVisible;
    }
    _updateShouldBeVisible() {
      let t3 = this._applyVisibilitySetting();
      this._shouldBeVisible !== t3 && (this._shouldBeVisible = t3, this.ensureVisibility());
    }
    setIsNeeded(t3) {
      this._isNeeded !== t3 && (this._isNeeded = t3, this.ensureVisibility());
    }
    setDomNode(t3) {
      this._domNode = t3, this._domNode.setClassName(this._invisibleClassName), this.setShouldBeVisible(false);
    }
    ensureVisibility() {
      if (!this._isNeeded) {
        this._hide(false);
        return;
      }
      this._shouldBeVisible ? this._reveal() : this._hide(true);
    }
    _reveal() {
      this._isVisible || (this._isVisible = true, this._revealTimer.setIfNotSet(() => {
        this._domNode?.setClassName(this._visibleClassName);
      }, 0));
    }
    _hide(t3) {
      this._revealTimer.cancel(), this._isVisible && (this._isVisible = false, this._domNode?.setClassName(this._invisibleClassName + (t3 ? " fade" : "")));
    }
  };
  var Ca = 140;
  var Ut2 = class extends lt2 {
    constructor(t3) {
      super(), this._lazyRender = t3.lazyRender, this._host = t3.host, this._scrollable = t3.scrollable, this._scrollByPage = t3.scrollByPage, this._scrollbarState = t3.scrollbarState, this._visibilityController = this._register(new Fr(t3.visibility, "visible scrollbar " + t3.extraScrollbarClassName, "invisible scrollbar " + t3.extraScrollbarClassName)), this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()), this._pointerMoveMonitor = this._register(new Wt2()), this._shouldRender = true, this.domNode = _t2(document.createElement("div")), this.domNode.setAttribute("role", "presentation"), this.domNode.setAttribute("aria-hidden", "true"), this._visibilityController.setDomNode(this.domNode), this.domNode.setPosition("absolute"), this._register(L2(this.domNode.domNode, Y2.POINTER_DOWN, (e3) => this._domNodePointerDown(e3)));
    }
    _createArrow(t3) {
      let e3 = this._register(new Or(t3));
      this.domNode.domNode.appendChild(e3.bgDomNode), this.domNode.domNode.appendChild(e3.domNode);
    }
    _createSlider(t3, e3, i3, r3) {
      this.slider = _t2(document.createElement("div")), this.slider.setClassName("slider"), this.slider.setPosition("absolute"), this.slider.setTop(t3), this.slider.setLeft(e3), typeof i3 == "number" && this.slider.setWidth(i3), typeof r3 == "number" && this.slider.setHeight(r3), this.slider.setLayerHinting(true), this.slider.setContain("strict"), this.domNode.domNode.appendChild(this.slider.domNode), this._register(L2(this.slider.domNode, Y2.POINTER_DOWN, (n2) => {
        n2.button === 0 && (n2.preventDefault(), this._sliderPointerDown(n2));
      })), this.onclick(this.slider.domNode, (n2) => {
        n2.leftButton && n2.stopPropagation();
      });
    }
    _onElementSize(t3) {
      return this._scrollbarState.setVisibleSize(t3) && (this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()), this._shouldRender = true, this._lazyRender || this.render()), this._shouldRender;
    }
    _onElementScrollSize(t3) {
      return this._scrollbarState.setScrollSize(t3) && (this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()), this._shouldRender = true, this._lazyRender || this.render()), this._shouldRender;
    }
    _onElementScrollPosition(t3) {
      return this._scrollbarState.setScrollPosition(t3) && (this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()), this._shouldRender = true, this._lazyRender || this.render()), this._shouldRender;
    }
    beginReveal() {
      this._visibilityController.setShouldBeVisible(true);
    }
    beginHide() {
      this._visibilityController.setShouldBeVisible(false);
    }
    render() {
      this._shouldRender && (this._shouldRender = false, this._renderDomNode(this._scrollbarState.getRectangleLargeSize(), this._scrollbarState.getRectangleSmallSize()), this._updateSlider(this._scrollbarState.getSliderSize(), this._scrollbarState.getArrowSize() + this._scrollbarState.getSliderPosition()));
    }
    _domNodePointerDown(t3) {
      t3.target === this.domNode.domNode && this._onPointerDown(t3);
    }
    delegatePointerDown(t3) {
      let e3 = this.domNode.domNode.getClientRects()[0].top, i3 = e3 + this._scrollbarState.getSliderPosition(), r3 = e3 + this._scrollbarState.getSliderPosition() + this._scrollbarState.getSliderSize(), n2 = this._sliderPointerPosition(t3);
      i3 <= n2 && n2 <= r3 ? t3.button === 0 && (t3.preventDefault(), this._sliderPointerDown(t3)) : this._onPointerDown(t3);
    }
    _onPointerDown(t3) {
      let e3, i3;
      if (t3.target === this.domNode.domNode && typeof t3.offsetX == "number" && typeof t3.offsetY == "number") e3 = t3.offsetX, i3 = t3.offsetY;
      else {
        let n2 = Fo(this.domNode.domNode);
        e3 = t3.pageX - n2.left, i3 = t3.pageY - n2.top;
      }
      let r3 = this._pointerDownRelativePosition(e3, i3);
      this._setDesiredScrollPositionNow(this._scrollByPage ? this._scrollbarState.getDesiredScrollPositionFromOffsetPaged(r3) : this._scrollbarState.getDesiredScrollPositionFromOffset(r3)), t3.button === 0 && (t3.preventDefault(), this._sliderPointerDown(t3));
    }
    _sliderPointerDown(t3) {
      if (!t3.target || !(t3.target instanceof Element)) return;
      let e3 = this._sliderPointerPosition(t3), i3 = this._sliderOrthogonalPointerPosition(t3), r3 = this._scrollbarState.clone();
      this.slider.toggleClassName("active", true), this._pointerMoveMonitor.startMonitoring(t3.target, t3.pointerId, t3.buttons, (n2) => {
        let o5 = this._sliderOrthogonalPointerPosition(n2), l3 = Math.abs(o5 - i3);
        if (wr && l3 > Ca) {
          this._setDesiredScrollPositionNow(r3.getScrollPosition());
          return;
        }
        let u3 = this._sliderPointerPosition(n2) - e3;
        this._setDesiredScrollPositionNow(r3.getDesiredScrollPositionFromDelta(u3));
      }, () => {
        this.slider.toggleClassName("active", false), this._host.onDragEnd();
      }), this._host.onDragStart();
    }
    _setDesiredScrollPositionNow(t3) {
      let e3 = {};
      this.writeScrollPosition(e3, t3), this._scrollable.setScrollPositionNow(e3);
    }
    updateScrollbarSize(t3) {
      this._updateScrollbarSize(t3), this._scrollbarState.setScrollbarSize(t3), this._shouldRender = true, this._lazyRender || this.render();
    }
    isNeeded() {
      return this._scrollbarState.isNeeded();
    }
  };
  var Kt2 = class s13 {
    constructor(t3, e3, i3, r3, n2, o5) {
      this._scrollbarSize = Math.round(e3), this._oppositeScrollbarSize = Math.round(i3), this._arrowSize = Math.round(t3), this._visibleSize = r3, this._scrollSize = n2, this._scrollPosition = o5, this._computedAvailableSize = 0, this._computedIsNeeded = false, this._computedSliderSize = 0, this._computedSliderRatio = 0, this._computedSliderPosition = 0, this._refreshComputedValues();
    }
    clone() {
      return new s13(this._arrowSize, this._scrollbarSize, this._oppositeScrollbarSize, this._visibleSize, this._scrollSize, this._scrollPosition);
    }
    setVisibleSize(t3) {
      let e3 = Math.round(t3);
      return this._visibleSize !== e3 ? (this._visibleSize = e3, this._refreshComputedValues(), true) : false;
    }
    setScrollSize(t3) {
      let e3 = Math.round(t3);
      return this._scrollSize !== e3 ? (this._scrollSize = e3, this._refreshComputedValues(), true) : false;
    }
    setScrollPosition(t3) {
      let e3 = Math.round(t3);
      return this._scrollPosition !== e3 ? (this._scrollPosition = e3, this._refreshComputedValues(), true) : false;
    }
    setScrollbarSize(t3) {
      this._scrollbarSize = Math.round(t3);
    }
    setOppositeScrollbarSize(t3) {
      this._oppositeScrollbarSize = Math.round(t3);
    }
    static _computeValues(t3, e3, i3, r3, n2) {
      let o5 = Math.max(0, i3 - t3), l3 = Math.max(0, o5 - 2 * e3), a7 = r3 > 0 && r3 > i3;
      if (!a7) return { computedAvailableSize: Math.round(o5), computedIsNeeded: a7, computedSliderSize: Math.round(l3), computedSliderRatio: 0, computedSliderPosition: 0 };
      let u3 = Math.round(Math.max(20, Math.floor(i3 * l3 / r3))), h4 = (l3 - u3) / (r3 - i3), c3 = n2 * h4;
      return { computedAvailableSize: Math.round(o5), computedIsNeeded: a7, computedSliderSize: Math.round(u3), computedSliderRatio: h4, computedSliderPosition: Math.round(c3) };
    }
    _refreshComputedValues() {
      let t3 = s13._computeValues(this._oppositeScrollbarSize, this._arrowSize, this._visibleSize, this._scrollSize, this._scrollPosition);
      this._computedAvailableSize = t3.computedAvailableSize, this._computedIsNeeded = t3.computedIsNeeded, this._computedSliderSize = t3.computedSliderSize, this._computedSliderRatio = t3.computedSliderRatio, this._computedSliderPosition = t3.computedSliderPosition;
    }
    getArrowSize() {
      return this._arrowSize;
    }
    getScrollPosition() {
      return this._scrollPosition;
    }
    getRectangleLargeSize() {
      return this._computedAvailableSize;
    }
    getRectangleSmallSize() {
      return this._scrollbarSize;
    }
    isNeeded() {
      return this._computedIsNeeded;
    }
    getSliderSize() {
      return this._computedSliderSize;
    }
    getSliderPosition() {
      return this._computedSliderPosition;
    }
    getDesiredScrollPositionFromOffset(t3) {
      if (!this._computedIsNeeded) return 0;
      let e3 = t3 - this._arrowSize - this._computedSliderSize / 2;
      return Math.round(e3 / this._computedSliderRatio);
    }
    getDesiredScrollPositionFromOffsetPaged(t3) {
      if (!this._computedIsNeeded) return 0;
      let e3 = t3 - this._arrowSize, i3 = this._scrollPosition;
      return e3 < this._computedSliderPosition ? i3 -= this._visibleSize : i3 += this._visibleSize, i3;
    }
    getDesiredScrollPositionFromDelta(t3) {
      if (!this._computedIsNeeded) return 0;
      let e3 = this._computedSliderPosition + t3;
      return Math.round(e3 / this._computedSliderRatio);
    }
  };
  var Wr = class extends Ut2 {
    constructor(t3, e3, i3) {
      let r3 = t3.getScrollDimensions(), n2 = t3.getCurrentScrollPosition();
      if (super({ lazyRender: e3.lazyRender, host: i3, scrollbarState: new Kt2(e3.horizontalHasArrows ? e3.arrowSize : 0, e3.horizontal === 2 ? 0 : e3.horizontalScrollbarSize, e3.vertical === 2 ? 0 : e3.verticalScrollbarSize, r3.width, r3.scrollWidth, n2.scrollLeft), visibility: e3.horizontal, extraScrollbarClassName: "horizontal", scrollable: t3, scrollByPage: e3.scrollByPage }), e3.horizontalHasArrows) throw new Error("horizontalHasArrows is not supported in xterm.js");
      this._createSlider(Math.floor((e3.horizontalScrollbarSize - e3.horizontalSliderSize) / 2), 0, void 0, e3.horizontalSliderSize);
    }
    _updateSlider(t3, e3) {
      this.slider.setWidth(t3), this.slider.setLeft(e3);
    }
    _renderDomNode(t3, e3) {
      this.domNode.setWidth(t3), this.domNode.setHeight(e3), this.domNode.setLeft(0), this.domNode.setBottom(0);
    }
    onDidScroll(t3) {
      return this._shouldRender = this._onElementScrollSize(t3.scrollWidth) || this._shouldRender, this._shouldRender = this._onElementScrollPosition(t3.scrollLeft) || this._shouldRender, this._shouldRender = this._onElementSize(t3.width) || this._shouldRender, this._shouldRender;
    }
    _pointerDownRelativePosition(t3, e3) {
      return t3;
    }
    _sliderPointerPosition(t3) {
      return t3.pageX;
    }
    _sliderOrthogonalPointerPosition(t3) {
      return t3.pageY;
    }
    _updateScrollbarSize(t3) {
      this.slider.setHeight(t3);
    }
    writeScrollPosition(t3, e3) {
      t3.scrollLeft = e3;
    }
    updateOptions(t3) {
      this.updateScrollbarSize(t3.horizontal === 2 ? 0 : t3.horizontalScrollbarSize), this._scrollbarState.setOppositeScrollbarSize(t3.vertical === 2 ? 0 : t3.verticalScrollbarSize), this._visibilityController.setVisibility(t3.horizontal), this._scrollByPage = t3.scrollByPage;
    }
  };
  var Ur = class extends Ut2 {
    constructor(t3, e3, i3) {
      let r3 = t3.getScrollDimensions(), n2 = t3.getCurrentScrollPosition();
      if (super({ lazyRender: e3.lazyRender, host: i3, scrollbarState: new Kt2(e3.verticalHasArrows ? e3.arrowSize : 0, e3.vertical === 2 ? 0 : e3.verticalScrollbarSize, 0, r3.height, r3.scrollHeight, n2.scrollTop), visibility: e3.vertical, extraScrollbarClassName: "vertical", scrollable: t3, scrollByPage: e3.scrollByPage }), e3.verticalHasArrows) throw new Error("horizontalHasArrows is not supported in xterm.js");
      this._createSlider(0, Math.floor((e3.verticalScrollbarSize - e3.verticalSliderSize) / 2), e3.verticalSliderSize, void 0);
    }
    _updateSlider(t3, e3) {
      this.slider.setHeight(t3), this.slider.setTop(e3);
    }
    _renderDomNode(t3, e3) {
      this.domNode.setWidth(e3), this.domNode.setHeight(t3), this.domNode.setRight(0), this.domNode.setTop(0);
    }
    onDidScroll(t3) {
      return this._shouldRender = this._onElementScrollSize(t3.scrollHeight) || this._shouldRender, this._shouldRender = this._onElementScrollPosition(t3.scrollTop) || this._shouldRender, this._shouldRender = this._onElementSize(t3.height) || this._shouldRender, this._shouldRender;
    }
    _pointerDownRelativePosition(t3, e3) {
      return e3;
    }
    _sliderPointerPosition(t3) {
      return t3.pageY;
    }
    _sliderOrthogonalPointerPosition(t3) {
      return t3.pageX;
    }
    _updateScrollbarSize(t3) {
      this.slider.setWidth(t3);
    }
    writeScrollPosition(t3, e3) {
      t3.scrollTop = e3;
    }
    updateOptions(t3) {
      this.updateScrollbarSize(t3.vertical === 2 ? 0 : t3.verticalScrollbarSize), this._scrollbarState.setOppositeScrollbarSize(0), this._visibilityController.setVisibility(t3.vertical), this._scrollByPage = t3.scrollByPage;
    }
  };
  var Ma = 500;
  var Ko = 50;
  var zo = true;
  var us = class {
    constructor(t3, e3, i3) {
      this.timestamp = t3, this.deltaX = e3, this.deltaY = i3, this.score = 0;
    }
  };
  var zr = class zr2 {
    constructor() {
      this._capacity = 5, this._memory = [], this._front = -1, this._rear = -1;
    }
    isPhysicalMouseWheel() {
      if (this._front === -1 && this._rear === -1) return false;
      let t3 = 1, e3 = 0, i3 = 1, r3 = this._rear;
      do {
        let n2 = r3 === this._front ? t3 : Math.pow(2, -i3);
        if (t3 -= n2, e3 += this._memory[r3].score * n2, r3 === this._front) break;
        r3 = (this._capacity + r3 - 1) % this._capacity, i3++;
      } while (true);
      return e3 <= 0.5;
    }
    acceptStandardWheelEvent(t3) {
      if (Ti) {
        let e3 = be(t3.browserEvent), i3 = mo(e3);
        this.accept(Date.now(), t3.deltaX * i3, t3.deltaY * i3);
      } else this.accept(Date.now(), t3.deltaX, t3.deltaY);
    }
    accept(t3, e3, i3) {
      let r3 = null, n2 = new us(t3, e3, i3);
      this._front === -1 && this._rear === -1 ? (this._memory[0] = n2, this._front = 0, this._rear = 0) : (r3 = this._memory[this._rear], this._rear = (this._rear + 1) % this._capacity, this._rear === this._front && (this._front = (this._front + 1) % this._capacity), this._memory[this._rear] = n2), n2.score = this._computeScore(n2, r3);
    }
    _computeScore(t3, e3) {
      if (Math.abs(t3.deltaX) > 0 && Math.abs(t3.deltaY) > 0) return 1;
      let i3 = 0.5;
      if ((!this._isAlmostInt(t3.deltaX) || !this._isAlmostInt(t3.deltaY)) && (i3 += 0.25), e3) {
        let r3 = Math.abs(t3.deltaX), n2 = Math.abs(t3.deltaY), o5 = Math.abs(e3.deltaX), l3 = Math.abs(e3.deltaY), a7 = Math.max(Math.min(r3, o5), 1), u3 = Math.max(Math.min(n2, l3), 1), h4 = Math.max(r3, o5), c3 = Math.max(n2, l3);
        h4 % a7 === 0 && c3 % u3 === 0 && (i3 -= 0.5);
      }
      return Math.min(Math.max(i3, 0), 1);
    }
    _isAlmostInt(t3) {
      return Math.abs(Math.round(t3) - t3) < 0.01;
    }
  };
  zr.INSTANCE = new zr();
  var hs2 = zr;
  var ds2 = class extends lt2 {
    constructor(e3, i3, r3) {
      super();
      this._onScroll = this._register(new v3());
      this.onScroll = this._onScroll.event;
      this._onWillScroll = this._register(new v3());
      this.onWillScroll = this._onWillScroll.event;
      this._options = Pa(i3), this._scrollable = r3, this._register(this._scrollable.onScroll((o5) => {
        this._onWillScroll.fire(o5), this._onDidScroll(o5), this._onScroll.fire(o5);
      }));
      let n2 = { onMouseWheel: (o5) => this._onMouseWheel(o5), onDragStart: () => this._onDragStart(), onDragEnd: () => this._onDragEnd() };
      this._verticalScrollbar = this._register(new Ur(this._scrollable, this._options, n2)), this._horizontalScrollbar = this._register(new Wr(this._scrollable, this._options, n2)), this._domNode = document.createElement("div"), this._domNode.className = "xterm-scrollable-element " + this._options.className, this._domNode.setAttribute("role", "presentation"), this._domNode.style.position = "relative", this._domNode.appendChild(e3), this._domNode.appendChild(this._horizontalScrollbar.domNode.domNode), this._domNode.appendChild(this._verticalScrollbar.domNode.domNode), this._options.useShadows ? (this._leftShadowDomNode = _t2(document.createElement("div")), this._leftShadowDomNode.setClassName("shadow"), this._domNode.appendChild(this._leftShadowDomNode.domNode), this._topShadowDomNode = _t2(document.createElement("div")), this._topShadowDomNode.setClassName("shadow"), this._domNode.appendChild(this._topShadowDomNode.domNode), this._topLeftShadowDomNode = _t2(document.createElement("div")), this._topLeftShadowDomNode.setClassName("shadow"), this._domNode.appendChild(this._topLeftShadowDomNode.domNode)) : (this._leftShadowDomNode = null, this._topShadowDomNode = null, this._topLeftShadowDomNode = null), this._listenOnDomNode = this._options.listenOnDomNode || this._domNode, this._mouseWheelToDispose = [], this._setListeningToMouseWheel(this._options.handleMouseWheel), this.onmouseover(this._listenOnDomNode, (o5) => this._onMouseOver(o5)), this.onmouseleave(this._listenOnDomNode, (o5) => this._onMouseLeave(o5)), this._hideTimeout = this._register(new Ye2()), this._isDragging = false, this._mouseIsOver = false, this._shouldRender = true, this._revealOnScroll = true;
    }
    get options() {
      return this._options;
    }
    dispose() {
      this._mouseWheelToDispose = Ne2(this._mouseWheelToDispose), super.dispose();
    }
    getDomNode() {
      return this._domNode;
    }
    getOverviewRulerLayoutInfo() {
      return { parent: this._domNode, insertBefore: this._verticalScrollbar.domNode.domNode };
    }
    delegateVerticalScrollbarPointerDown(e3) {
      this._verticalScrollbar.delegatePointerDown(e3);
    }
    getScrollDimensions() {
      return this._scrollable.getScrollDimensions();
    }
    setScrollDimensions(e3) {
      this._scrollable.setScrollDimensions(e3, false);
    }
    updateClassName(e3) {
      this._options.className = e3, Te2 && (this._options.className += " mac"), this._domNode.className = "xterm-scrollable-element " + this._options.className;
    }
    updateOptions(e3) {
      typeof e3.handleMouseWheel < "u" && (this._options.handleMouseWheel = e3.handleMouseWheel, this._setListeningToMouseWheel(this._options.handleMouseWheel)), typeof e3.mouseWheelScrollSensitivity < "u" && (this._options.mouseWheelScrollSensitivity = e3.mouseWheelScrollSensitivity), typeof e3.fastScrollSensitivity < "u" && (this._options.fastScrollSensitivity = e3.fastScrollSensitivity), typeof e3.scrollPredominantAxis < "u" && (this._options.scrollPredominantAxis = e3.scrollPredominantAxis), typeof e3.horizontal < "u" && (this._options.horizontal = e3.horizontal), typeof e3.vertical < "u" && (this._options.vertical = e3.vertical), typeof e3.horizontalScrollbarSize < "u" && (this._options.horizontalScrollbarSize = e3.horizontalScrollbarSize), typeof e3.verticalScrollbarSize < "u" && (this._options.verticalScrollbarSize = e3.verticalScrollbarSize), typeof e3.scrollByPage < "u" && (this._options.scrollByPage = e3.scrollByPage), this._horizontalScrollbar.updateOptions(this._options), this._verticalScrollbar.updateOptions(this._options), this._options.lazyRender || this._render();
    }
    setRevealOnScroll(e3) {
      this._revealOnScroll = e3;
    }
    delegateScrollFromMouseWheelEvent(e3) {
      this._onMouseWheel(new xi(e3));
    }
    _setListeningToMouseWheel(e3) {
      if (this._mouseWheelToDispose.length > 0 !== e3 && (this._mouseWheelToDispose = Ne2(this._mouseWheelToDispose), e3)) {
        let r3 = (n2) => {
          this._onMouseWheel(new xi(n2));
        };
        this._mouseWheelToDispose.push(L2(this._listenOnDomNode, Y2.MOUSE_WHEEL, r3, { passive: false }));
      }
    }
    _onMouseWheel(e3) {
      if (e3.browserEvent?.defaultPrevented) return;
      let i3 = hs2.INSTANCE;
      zo && i3.acceptStandardWheelEvent(e3);
      let r3 = false;
      if (e3.deltaY || e3.deltaX) {
        let o5 = e3.deltaY * this._options.mouseWheelScrollSensitivity, l3 = e3.deltaX * this._options.mouseWheelScrollSensitivity;
        this._options.scrollPredominantAxis && (this._options.scrollYToX && l3 + o5 === 0 ? l3 = o5 = 0 : Math.abs(o5) >= Math.abs(l3) ? l3 = 0 : o5 = 0), this._options.flipAxes && ([o5, l3] = [l3, o5]);
        let a7 = !Te2 && e3.browserEvent && e3.browserEvent.shiftKey;
        (this._options.scrollYToX || a7) && !l3 && (l3 = o5, o5 = 0), e3.browserEvent && e3.browserEvent.altKey && (l3 = l3 * this._options.fastScrollSensitivity, o5 = o5 * this._options.fastScrollSensitivity);
        let u3 = this._scrollable.getFutureScrollPosition(), h4 = {};
        if (o5) {
          let c3 = Ko * o5, d2 = u3.scrollTop - (c3 < 0 ? Math.floor(c3) : Math.ceil(c3));
          this._verticalScrollbar.writeScrollPosition(h4, d2);
        }
        if (l3) {
          let c3 = Ko * l3, d2 = u3.scrollLeft - (c3 < 0 ? Math.floor(c3) : Math.ceil(c3));
          this._horizontalScrollbar.writeScrollPosition(h4, d2);
        }
        h4 = this._scrollable.validateScrollPosition(h4), (u3.scrollLeft !== h4.scrollLeft || u3.scrollTop !== h4.scrollTop) && (zo && this._options.mouseWheelSmoothScroll && i3.isPhysicalMouseWheel() ? this._scrollable.setScrollPositionSmooth(h4) : this._scrollable.setScrollPositionNow(h4), r3 = true);
      }
      let n2 = r3;
      !n2 && this._options.alwaysConsumeMouseWheel && (n2 = true), !n2 && this._options.consumeMouseWheelIfScrollbarIsNeeded && (this._verticalScrollbar.isNeeded() || this._horizontalScrollbar.isNeeded()) && (n2 = true), n2 && (e3.preventDefault(), e3.stopPropagation());
    }
    _onDidScroll(e3) {
      this._shouldRender = this._horizontalScrollbar.onDidScroll(e3) || this._shouldRender, this._shouldRender = this._verticalScrollbar.onDidScroll(e3) || this._shouldRender, this._options.useShadows && (this._shouldRender = true), this._revealOnScroll && this._reveal(), this._options.lazyRender || this._render();
    }
    renderNow() {
      if (!this._options.lazyRender) throw new Error("Please use `lazyRender` together with `renderNow`!");
      this._render();
    }
    _render() {
      if (this._shouldRender && (this._shouldRender = false, this._horizontalScrollbar.render(), this._verticalScrollbar.render(), this._options.useShadows)) {
        let e3 = this._scrollable.getCurrentScrollPosition(), i3 = e3.scrollTop > 0, r3 = e3.scrollLeft > 0, n2 = r3 ? " left" : "", o5 = i3 ? " top" : "", l3 = r3 || i3 ? " top-left-corner" : "";
        this._leftShadowDomNode.setClassName(`shadow${n2}`), this._topShadowDomNode.setClassName(`shadow${o5}`), this._topLeftShadowDomNode.setClassName(`shadow${l3}${o5}${n2}`);
      }
    }
    _onDragStart() {
      this._isDragging = true, this._reveal();
    }
    _onDragEnd() {
      this._isDragging = false, this._hide();
    }
    _onMouseLeave(e3) {
      this._mouseIsOver = false, this._hide();
    }
    _onMouseOver(e3) {
      this._mouseIsOver = true, this._reveal();
    }
    _reveal() {
      this._verticalScrollbar.beginReveal(), this._horizontalScrollbar.beginReveal(), this._scheduleHide();
    }
    _hide() {
      !this._mouseIsOver && !this._isDragging && (this._verticalScrollbar.beginHide(), this._horizontalScrollbar.beginHide());
    }
    _scheduleHide() {
      !this._mouseIsOver && !this._isDragging && this._hideTimeout.cancelAndSet(() => this._hide(), Ma);
    }
  };
  var Kr = class extends ds2 {
    constructor(t3, e3, i3) {
      super(t3, e3, i3);
    }
    setScrollPosition(t3) {
      t3.reuseAnimation ? this._scrollable.setScrollPositionSmooth(t3, t3.reuseAnimation) : this._scrollable.setScrollPositionNow(t3);
    }
    getScrollPosition() {
      return this._scrollable.getCurrentScrollPosition();
    }
  };
  function Pa(s17) {
    let t3 = { lazyRender: typeof s17.lazyRender < "u" ? s17.lazyRender : false, className: typeof s17.className < "u" ? s17.className : "", useShadows: typeof s17.useShadows < "u" ? s17.useShadows : true, handleMouseWheel: typeof s17.handleMouseWheel < "u" ? s17.handleMouseWheel : true, flipAxes: typeof s17.flipAxes < "u" ? s17.flipAxes : false, consumeMouseWheelIfScrollbarIsNeeded: typeof s17.consumeMouseWheelIfScrollbarIsNeeded < "u" ? s17.consumeMouseWheelIfScrollbarIsNeeded : false, alwaysConsumeMouseWheel: typeof s17.alwaysConsumeMouseWheel < "u" ? s17.alwaysConsumeMouseWheel : false, scrollYToX: typeof s17.scrollYToX < "u" ? s17.scrollYToX : false, mouseWheelScrollSensitivity: typeof s17.mouseWheelScrollSensitivity < "u" ? s17.mouseWheelScrollSensitivity : 1, fastScrollSensitivity: typeof s17.fastScrollSensitivity < "u" ? s17.fastScrollSensitivity : 5, scrollPredominantAxis: typeof s17.scrollPredominantAxis < "u" ? s17.scrollPredominantAxis : true, mouseWheelSmoothScroll: typeof s17.mouseWheelSmoothScroll < "u" ? s17.mouseWheelSmoothScroll : true, arrowSize: typeof s17.arrowSize < "u" ? s17.arrowSize : 11, listenOnDomNode: typeof s17.listenOnDomNode < "u" ? s17.listenOnDomNode : null, horizontal: typeof s17.horizontal < "u" ? s17.horizontal : 1, horizontalScrollbarSize: typeof s17.horizontalScrollbarSize < "u" ? s17.horizontalScrollbarSize : 10, horizontalSliderSize: typeof s17.horizontalSliderSize < "u" ? s17.horizontalSliderSize : 0, horizontalHasArrows: typeof s17.horizontalHasArrows < "u" ? s17.horizontalHasArrows : false, vertical: typeof s17.vertical < "u" ? s17.vertical : 1, verticalScrollbarSize: typeof s17.verticalScrollbarSize < "u" ? s17.verticalScrollbarSize : 10, verticalHasArrows: typeof s17.verticalHasArrows < "u" ? s17.verticalHasArrows : false, verticalSliderSize: typeof s17.verticalSliderSize < "u" ? s17.verticalSliderSize : 0, scrollByPage: typeof s17.scrollByPage < "u" ? s17.scrollByPage : false };
    return t3.horizontalSliderSize = typeof s17.horizontalSliderSize < "u" ? s17.horizontalSliderSize : t3.horizontalScrollbarSize, t3.verticalSliderSize = typeof s17.verticalSliderSize < "u" ? s17.verticalSliderSize : t3.verticalScrollbarSize, Te2 && (t3.className += " mac"), t3;
  }
  var zt2 = class extends D4 {
    constructor(e3, i3, r3, n2, o5, l3, a7, u3) {
      super();
      this._bufferService = r3;
      this._optionsService = a7;
      this._renderService = u3;
      this._onRequestScrollLines = this._register(new v3());
      this.onRequestScrollLines = this._onRequestScrollLines.event;
      this._isSyncing = false;
      this._isHandlingScroll = false;
      this._suppressOnScrollHandler = false;
      let h4 = this._register(new Ri({ forceIntegerValues: false, smoothScrollDuration: this._optionsService.rawOptions.smoothScrollDuration, scheduleAtNextAnimationFrame: (c3) => mt(n2.window, c3) }));
      this._register(this._optionsService.onSpecificOptionChange("smoothScrollDuration", () => {
        h4.setSmoothScrollDuration(this._optionsService.rawOptions.smoothScrollDuration);
      })), this._scrollableElement = this._register(new Kr(i3, { vertical: 1, horizontal: 2, useShadows: false, mouseWheelSmoothScroll: true, ...this._getChangeOptions() }, h4)), this._register(this._optionsService.onMultipleOptionChange(["scrollSensitivity", "fastScrollSensitivity", "overviewRuler"], () => this._scrollableElement.updateOptions(this._getChangeOptions()))), this._register(o5.onProtocolChange((c3) => {
        this._scrollableElement.updateOptions({ handleMouseWheel: !(c3 & 16) });
      })), this._scrollableElement.setScrollDimensions({ height: 0, scrollHeight: 0 }), this._register($2.runAndSubscribe(l3.onChangeColors, () => {
        this._scrollableElement.getDomNode().style.backgroundColor = l3.colors.background.css;
      })), e3.appendChild(this._scrollableElement.getDomNode()), this._register(C3(() => this._scrollableElement.getDomNode().remove())), this._styleElement = n2.mainDocument.createElement("style"), i3.appendChild(this._styleElement), this._register(C3(() => this._styleElement.remove())), this._register($2.runAndSubscribe(l3.onChangeColors, () => {
        this._styleElement.textContent = [".xterm .xterm-scrollable-element > .scrollbar > .slider {", `  background: ${l3.colors.scrollbarSliderBackground.css};`, "}", ".xterm .xterm-scrollable-element > .scrollbar > .slider:hover {", `  background: ${l3.colors.scrollbarSliderHoverBackground.css};`, "}", ".xterm .xterm-scrollable-element > .scrollbar > .slider.active {", `  background: ${l3.colors.scrollbarSliderActiveBackground.css};`, "}"].join(`
`);
      })), this._register(this._bufferService.onResize(() => this.queueSync())), this._register(this._bufferService.buffers.onBufferActivate(() => {
        this._latestYDisp = void 0, this.queueSync();
      })), this._register(this._bufferService.onScroll(() => this._sync())), this._register(this._scrollableElement.onScroll((c3) => this._handleScroll(c3)));
    }
    scrollLines(e3) {
      let i3 = this._scrollableElement.getScrollPosition();
      this._scrollableElement.setScrollPosition({ reuseAnimation: true, scrollTop: i3.scrollTop + e3 * this._renderService.dimensions.css.cell.height });
    }
    scrollToLine(e3, i3) {
      i3 && (this._latestYDisp = e3), this._scrollableElement.setScrollPosition({ reuseAnimation: !i3, scrollTop: e3 * this._renderService.dimensions.css.cell.height });
    }
    _getChangeOptions() {
      return { mouseWheelScrollSensitivity: this._optionsService.rawOptions.scrollSensitivity, fastScrollSensitivity: this._optionsService.rawOptions.fastScrollSensitivity, verticalScrollbarSize: this._optionsService.rawOptions.overviewRuler?.width || 14 };
    }
    queueSync(e3) {
      e3 !== void 0 && (this._latestYDisp = e3), this._queuedAnimationFrame === void 0 && (this._queuedAnimationFrame = this._renderService.addRefreshCallback(() => {
        this._queuedAnimationFrame = void 0, this._sync(this._latestYDisp);
      }));
    }
    _sync(e3 = this._bufferService.buffer.ydisp) {
      !this._renderService || this._isSyncing || (this._isSyncing = true, this._suppressOnScrollHandler = true, this._scrollableElement.setScrollDimensions({ height: this._renderService.dimensions.css.canvas.height, scrollHeight: this._renderService.dimensions.css.cell.height * this._bufferService.buffer.lines.length }), this._suppressOnScrollHandler = false, e3 !== this._latestYDisp && this._scrollableElement.setScrollPosition({ scrollTop: e3 * this._renderService.dimensions.css.cell.height }), this._isSyncing = false);
    }
    _handleScroll(e3) {
      if (!this._renderService || this._isHandlingScroll || this._suppressOnScrollHandler) return;
      this._isHandlingScroll = true;
      let i3 = Math.round(e3.scrollTop / this._renderService.dimensions.css.cell.height), r3 = i3 - this._bufferService.buffer.ydisp;
      r3 !== 0 && (this._latestYDisp = i3, this._onRequestScrollLines.fire(r3)), this._isHandlingScroll = false;
    }
  };
  zt2 = M([S2(2, F2), S2(3, ae), S2(4, rr2), S2(5, Re2), S2(6, H3), S2(7, ce2)], zt2);
  var Gt2 = class extends D4 {
    constructor(e3, i3, r3, n2, o5) {
      super();
      this._screenElement = e3;
      this._bufferService = i3;
      this._coreBrowserService = r3;
      this._decorationService = n2;
      this._renderService = o5;
      this._decorationElements = /* @__PURE__ */ new Map();
      this._altBufferIsActive = false;
      this._dimensionsChanged = false;
      this._container = document.createElement("div"), this._container.classList.add("xterm-decoration-container"), this._screenElement.appendChild(this._container), this._register(this._renderService.onRenderedViewportChange(() => this._doRefreshDecorations())), this._register(this._renderService.onDimensionsChange(() => {
        this._dimensionsChanged = true, this._queueRefresh();
      })), this._register(this._coreBrowserService.onDprChange(() => this._queueRefresh())), this._register(this._bufferService.buffers.onBufferActivate(() => {
        this._altBufferIsActive = this._bufferService.buffer === this._bufferService.buffers.alt;
      })), this._register(this._decorationService.onDecorationRegistered(() => this._queueRefresh())), this._register(this._decorationService.onDecorationRemoved((l3) => this._removeDecoration(l3))), this._register(C3(() => {
        this._container.remove(), this._decorationElements.clear();
      }));
    }
    _queueRefresh() {
      this._animationFrame === void 0 && (this._animationFrame = this._renderService.addRefreshCallback(() => {
        this._doRefreshDecorations(), this._animationFrame = void 0;
      }));
    }
    _doRefreshDecorations() {
      for (let e3 of this._decorationService.decorations) this._renderDecoration(e3);
      this._dimensionsChanged = false;
    }
    _renderDecoration(e3) {
      this._refreshStyle(e3), this._dimensionsChanged && this._refreshXPosition(e3);
    }
    _createElement(e3) {
      let i3 = this._coreBrowserService.mainDocument.createElement("div");
      i3.classList.add("xterm-decoration"), i3.classList.toggle("xterm-decoration-top-layer", e3?.options?.layer === "top"), i3.style.width = `${Math.round((e3.options.width || 1) * this._renderService.dimensions.css.cell.width)}px`, i3.style.height = `${(e3.options.height || 1) * this._renderService.dimensions.css.cell.height}px`, i3.style.top = `${(e3.marker.line - this._bufferService.buffers.active.ydisp) * this._renderService.dimensions.css.cell.height}px`, i3.style.lineHeight = `${this._renderService.dimensions.css.cell.height}px`;
      let r3 = e3.options.x ?? 0;
      return r3 && r3 > this._bufferService.cols && (i3.style.display = "none"), this._refreshXPosition(e3, i3), i3;
    }
    _refreshStyle(e3) {
      let i3 = e3.marker.line - this._bufferService.buffers.active.ydisp;
      if (i3 < 0 || i3 >= this._bufferService.rows) e3.element && (e3.element.style.display = "none", e3.onRenderEmitter.fire(e3.element));
      else {
        let r3 = this._decorationElements.get(e3);
        r3 || (r3 = this._createElement(e3), e3.element = r3, this._decorationElements.set(e3, r3), this._container.appendChild(r3), e3.onDispose(() => {
          this._decorationElements.delete(e3), r3.remove();
        })), r3.style.display = this._altBufferIsActive ? "none" : "block", this._altBufferIsActive || (r3.style.width = `${Math.round((e3.options.width || 1) * this._renderService.dimensions.css.cell.width)}px`, r3.style.height = `${(e3.options.height || 1) * this._renderService.dimensions.css.cell.height}px`, r3.style.top = `${i3 * this._renderService.dimensions.css.cell.height}px`, r3.style.lineHeight = `${this._renderService.dimensions.css.cell.height}px`), e3.onRenderEmitter.fire(r3);
      }
    }
    _refreshXPosition(e3, i3 = e3.element) {
      if (!i3) return;
      let r3 = e3.options.x ?? 0;
      (e3.options.anchor || "left") === "right" ? i3.style.right = r3 ? `${r3 * this._renderService.dimensions.css.cell.width}px` : "" : i3.style.left = r3 ? `${r3 * this._renderService.dimensions.css.cell.width}px` : "";
    }
    _removeDecoration(e3) {
      this._decorationElements.get(e3)?.remove(), this._decorationElements.delete(e3), e3.dispose();
    }
  };
  Gt2 = M([S2(1, F2), S2(2, ae), S2(3, Be2), S2(4, ce2)], Gt2);
  var Gr = class {
    constructor() {
      this._zones = [];
      this._zonePool = [];
      this._zonePoolIndex = 0;
      this._linePadding = { full: 0, left: 0, center: 0, right: 0 };
    }
    get zones() {
      return this._zonePool.length = Math.min(this._zonePool.length, this._zones.length), this._zones;
    }
    clear() {
      this._zones.length = 0, this._zonePoolIndex = 0;
    }
    addDecoration(t3) {
      if (t3.options.overviewRulerOptions) {
        for (let e3 of this._zones) if (e3.color === t3.options.overviewRulerOptions.color && e3.position === t3.options.overviewRulerOptions.position) {
          if (this._lineIntersectsZone(e3, t3.marker.line)) return;
          if (this._lineAdjacentToZone(e3, t3.marker.line, t3.options.overviewRulerOptions.position)) {
            this._addLineToZone(e3, t3.marker.line);
            return;
          }
        }
        if (this._zonePoolIndex < this._zonePool.length) {
          this._zonePool[this._zonePoolIndex].color = t3.options.overviewRulerOptions.color, this._zonePool[this._zonePoolIndex].position = t3.options.overviewRulerOptions.position, this._zonePool[this._zonePoolIndex].startBufferLine = t3.marker.line, this._zonePool[this._zonePoolIndex].endBufferLine = t3.marker.line, this._zones.push(this._zonePool[this._zonePoolIndex++]);
          return;
        }
        this._zones.push({ color: t3.options.overviewRulerOptions.color, position: t3.options.overviewRulerOptions.position, startBufferLine: t3.marker.line, endBufferLine: t3.marker.line }), this._zonePool.push(this._zones[this._zones.length - 1]), this._zonePoolIndex++;
      }
    }
    setPadding(t3) {
      this._linePadding = t3;
    }
    _lineIntersectsZone(t3, e3) {
      return e3 >= t3.startBufferLine && e3 <= t3.endBufferLine;
    }
    _lineAdjacentToZone(t3, e3, i3) {
      return e3 >= t3.startBufferLine - this._linePadding[i3 || "full"] && e3 <= t3.endBufferLine + this._linePadding[i3 || "full"];
    }
    _addLineToZone(t3, e3) {
      t3.startBufferLine = Math.min(t3.startBufferLine, e3), t3.endBufferLine = Math.max(t3.endBufferLine, e3);
    }
  };
  var We = { full: 0, left: 0, center: 0, right: 0 };
  var at2 = { full: 0, left: 0, center: 0, right: 0 };
  var Li = { full: 0, left: 0, center: 0, right: 0 };
  var bt2 = class extends D4 {
    constructor(e3, i3, r3, n2, o5, l3, a7, u3) {
      super();
      this._viewportElement = e3;
      this._screenElement = i3;
      this._bufferService = r3;
      this._decorationService = n2;
      this._renderService = o5;
      this._optionsService = l3;
      this._themeService = a7;
      this._coreBrowserService = u3;
      this._colorZoneStore = new Gr();
      this._shouldUpdateDimensions = true;
      this._shouldUpdateAnchor = true;
      this._lastKnownBufferLength = 0;
      this._canvas = this._coreBrowserService.mainDocument.createElement("canvas"), this._canvas.classList.add("xterm-decoration-overview-ruler"), this._refreshCanvasDimensions(), this._viewportElement.parentElement?.insertBefore(this._canvas, this._viewportElement), this._register(C3(() => this._canvas?.remove()));
      let h4 = this._canvas.getContext("2d");
      if (h4) this._ctx = h4;
      else throw new Error("Ctx cannot be null");
      this._register(this._decorationService.onDecorationRegistered(() => this._queueRefresh(void 0, true))), this._register(this._decorationService.onDecorationRemoved(() => this._queueRefresh(void 0, true))), this._register(this._renderService.onRenderedViewportChange(() => this._queueRefresh())), this._register(this._bufferService.buffers.onBufferActivate(() => {
        this._canvas.style.display = this._bufferService.buffer === this._bufferService.buffers.alt ? "none" : "block";
      })), this._register(this._bufferService.onScroll(() => {
        this._lastKnownBufferLength !== this._bufferService.buffers.normal.lines.length && (this._refreshDrawHeightConstants(), this._refreshColorZonePadding());
      })), this._register(this._renderService.onRender(() => {
        (!this._containerHeight || this._containerHeight !== this._screenElement.clientHeight) && (this._queueRefresh(true), this._containerHeight = this._screenElement.clientHeight);
      })), this._register(this._coreBrowserService.onDprChange(() => this._queueRefresh(true))), this._register(this._optionsService.onSpecificOptionChange("overviewRuler", () => this._queueRefresh(true))), this._register(this._themeService.onChangeColors(() => this._queueRefresh())), this._queueRefresh(true);
    }
    get _width() {
      return this._optionsService.options.overviewRuler?.width || 0;
    }
    _refreshDrawConstants() {
      let e3 = Math.floor((this._canvas.width - 1) / 3), i3 = Math.ceil((this._canvas.width - 1) / 3);
      at2.full = this._canvas.width, at2.left = e3, at2.center = i3, at2.right = e3, this._refreshDrawHeightConstants(), Li.full = 1, Li.left = 1, Li.center = 1 + at2.left, Li.right = 1 + at2.left + at2.center;
    }
    _refreshDrawHeightConstants() {
      We.full = Math.round(2 * this._coreBrowserService.dpr);
      let e3 = this._canvas.height / this._bufferService.buffer.lines.length, i3 = Math.round(Math.max(Math.min(e3, 12), 6) * this._coreBrowserService.dpr);
      We.left = i3, We.center = i3, We.right = i3;
    }
    _refreshColorZonePadding() {
      this._colorZoneStore.setPadding({ full: Math.floor(this._bufferService.buffers.active.lines.length / (this._canvas.height - 1) * We.full), left: Math.floor(this._bufferService.buffers.active.lines.length / (this._canvas.height - 1) * We.left), center: Math.floor(this._bufferService.buffers.active.lines.length / (this._canvas.height - 1) * We.center), right: Math.floor(this._bufferService.buffers.active.lines.length / (this._canvas.height - 1) * We.right) }), this._lastKnownBufferLength = this._bufferService.buffers.normal.lines.length;
    }
    _refreshCanvasDimensions() {
      this._canvas.style.width = `${this._width}px`, this._canvas.width = Math.round(this._width * this._coreBrowserService.dpr), this._canvas.style.height = `${this._screenElement.clientHeight}px`, this._canvas.height = Math.round(this._screenElement.clientHeight * this._coreBrowserService.dpr), this._refreshDrawConstants(), this._refreshColorZonePadding();
    }
    _refreshDecorations() {
      this._shouldUpdateDimensions && this._refreshCanvasDimensions(), this._ctx.clearRect(0, 0, this._canvas.width, this._canvas.height), this._colorZoneStore.clear();
      for (let i3 of this._decorationService.decorations) this._colorZoneStore.addDecoration(i3);
      this._ctx.lineWidth = 1, this._renderRulerOutline();
      let e3 = this._colorZoneStore.zones;
      for (let i3 of e3) i3.position !== "full" && this._renderColorZone(i3);
      for (let i3 of e3) i3.position === "full" && this._renderColorZone(i3);
      this._shouldUpdateDimensions = false, this._shouldUpdateAnchor = false;
    }
    _renderRulerOutline() {
      this._ctx.fillStyle = this._themeService.colors.overviewRulerBorder.css, this._ctx.fillRect(0, 0, 1, this._canvas.height), this._optionsService.rawOptions.overviewRuler.showTopBorder && this._ctx.fillRect(1, 0, this._canvas.width - 1, 1), this._optionsService.rawOptions.overviewRuler.showBottomBorder && this._ctx.fillRect(1, this._canvas.height - 1, this._canvas.width - 1, this._canvas.height);
    }
    _renderColorZone(e3) {
      this._ctx.fillStyle = e3.color, this._ctx.fillRect(Li[e3.position || "full"], Math.round((this._canvas.height - 1) * (e3.startBufferLine / this._bufferService.buffers.active.lines.length) - We[e3.position || "full"] / 2), at2[e3.position || "full"], Math.round((this._canvas.height - 1) * ((e3.endBufferLine - e3.startBufferLine) / this._bufferService.buffers.active.lines.length) + We[e3.position || "full"]));
    }
    _queueRefresh(e3, i3) {
      this._shouldUpdateDimensions = e3 || this._shouldUpdateDimensions, this._shouldUpdateAnchor = i3 || this._shouldUpdateAnchor, this._animationFrame === void 0 && (this._animationFrame = this._coreBrowserService.window.requestAnimationFrame(() => {
        this._refreshDecorations(), this._animationFrame = void 0;
      }));
    }
  };
  bt2 = M([S2(2, F2), S2(3, Be2), S2(4, ce2), S2(5, H3), S2(6, Re2), S2(7, ae)], bt2);
  var b;
  ((E2) => (E2.NUL = "\0", E2.SOH = "", E2.STX = "", E2.ETX = "", E2.EOT = "", E2.ENQ = "", E2.ACK = "", E2.BEL = "\x07", E2.BS = "\b", E2.HT = "	", E2.LF = `
`, E2.VT = "\v", E2.FF = "\f", E2.CR = "\r", E2.SO = "", E2.SI = "", E2.DLE = "", E2.DC1 = "", E2.DC2 = "", E2.DC3 = "", E2.DC4 = "", E2.NAK = "", E2.SYN = "", E2.ETB = "", E2.CAN = "", E2.EM = "", E2.SUB = "", E2.ESC = "\x1B", E2.FS = "", E2.GS = "", E2.RS = "", E2.US = "", E2.SP = " ", E2.DEL = "\x7F"))(b ||= {});
  var Ai;
  ((g4) => (g4.PAD = "\x80", g4.HOP = "\x81", g4.BPH = "\x82", g4.NBH = "\x83", g4.IND = "\x84", g4.NEL = "\x85", g4.SSA = "\x86", g4.ESA = "\x87", g4.HTS = "\x88", g4.HTJ = "\x89", g4.VTS = "\x8A", g4.PLD = "\x8B", g4.PLU = "\x8C", g4.RI = "\x8D", g4.SS2 = "\x8E", g4.SS3 = "\x8F", g4.DCS = "\x90", g4.PU1 = "\x91", g4.PU2 = "\x92", g4.STS = "\x93", g4.CCH = "\x94", g4.MW = "\x95", g4.SPA = "\x96", g4.EPA = "\x97", g4.SOS = "\x98", g4.SGCI = "\x99", g4.SCI = "\x9A", g4.CSI = "\x9B", g4.ST = "\x9C", g4.OSC = "\x9D", g4.PM = "\x9E", g4.APC = "\x9F"))(Ai ||= {});
  var fs;
  ((t3) => t3.ST = `${b.ESC}\\`)(fs ||= {});
  var $t2 = class {
    constructor(t3, e3, i3, r3, n2, o5) {
      this._textarea = t3;
      this._compositionView = e3;
      this._bufferService = i3;
      this._optionsService = r3;
      this._coreService = n2;
      this._renderService = o5;
      this._isComposing = false, this._isSendingComposition = false, this._compositionPosition = { start: 0, end: 0 }, this._dataAlreadySent = "";
    }
    get isComposing() {
      return this._isComposing;
    }
    compositionstart() {
      this._isComposing = true, this._compositionPosition.start = this._textarea.value.length, this._compositionView.textContent = "", this._dataAlreadySent = "", this._compositionView.classList.add("active");
    }
    compositionupdate(t3) {
      this._compositionView.textContent = t3.data, this.updateCompositionElements(), setTimeout(() => {
        this._compositionPosition.end = this._textarea.value.length;
      }, 0);
    }
    compositionend() {
      this._finalizeComposition(true);
    }
    keydown(t3) {
      if (this._isComposing || this._isSendingComposition) {
        if (t3.keyCode === 20 || t3.keyCode === 229 || t3.keyCode === 16 || t3.keyCode === 17 || t3.keyCode === 18) return false;
        this._finalizeComposition(false);
      }
      return t3.keyCode === 229 ? (this._handleAnyTextareaChanges(), false) : true;
    }
    _finalizeComposition(t3) {
      if (this._compositionView.classList.remove("active"), this._isComposing = false, t3) {
        let e3 = { start: this._compositionPosition.start, end: this._compositionPosition.end };
        this._isSendingComposition = true, setTimeout(() => {
          if (this._isSendingComposition) {
            this._isSendingComposition = false;
            let i3;
            e3.start += this._dataAlreadySent.length, this._isComposing ? i3 = this._textarea.value.substring(e3.start, this._compositionPosition.start) : i3 = this._textarea.value.substring(e3.start), i3.length > 0 && this._coreService.triggerDataEvent(i3, true);
          }
        }, 0);
      } else {
        this._isSendingComposition = false;
        let e3 = this._textarea.value.substring(this._compositionPosition.start, this._compositionPosition.end);
        this._coreService.triggerDataEvent(e3, true);
      }
    }
    _handleAnyTextareaChanges() {
      let t3 = this._textarea.value;
      setTimeout(() => {
        if (!this._isComposing) {
          let e3 = this._textarea.value, i3 = e3.replace(t3, "");
          this._dataAlreadySent = i3, e3.length > t3.length ? this._coreService.triggerDataEvent(i3, true) : e3.length < t3.length ? this._coreService.triggerDataEvent(`${b.DEL}`, true) : e3.length === t3.length && e3 !== t3 && this._coreService.triggerDataEvent(e3, true);
        }
      }, 0);
    }
    updateCompositionElements(t3) {
      if (this._isComposing) {
        if (this._bufferService.buffer.isCursorInViewport) {
          let e3 = Math.min(this._bufferService.buffer.x, this._bufferService.cols - 1), i3 = this._renderService.dimensions.css.cell.height, r3 = this._bufferService.buffer.y * this._renderService.dimensions.css.cell.height, n2 = e3 * this._renderService.dimensions.css.cell.width;
          this._compositionView.style.left = n2 + "px", this._compositionView.style.top = r3 + "px", this._compositionView.style.height = i3 + "px", this._compositionView.style.lineHeight = i3 + "px", this._compositionView.style.fontFamily = this._optionsService.rawOptions.fontFamily, this._compositionView.style.fontSize = this._optionsService.rawOptions.fontSize + "px";
          let o5 = this._compositionView.getBoundingClientRect();
          this._textarea.style.left = n2 + "px", this._textarea.style.top = r3 + "px", this._textarea.style.width = Math.max(o5.width, 1) + "px", this._textarea.style.height = Math.max(o5.height, 1) + "px", this._textarea.style.lineHeight = o5.height + "px";
        }
        t3 || setTimeout(() => this.updateCompositionElements(true), 0);
      }
    }
  };
  $t2 = M([S2(2, F2), S2(3, H3), S2(4, ge2), S2(5, ce2)], $t2);
  var ue2 = 0;
  var he = 0;
  var de = 0;
  var J3 = 0;
  var ps2 = { css: "#00000000", rgba: 0 };
  var j3;
  ((i3) => {
    function s17(r3, n2, o5, l3) {
      return l3 !== void 0 ? `#${vt2(r3)}${vt2(n2)}${vt2(o5)}${vt2(l3)}` : `#${vt2(r3)}${vt2(n2)}${vt2(o5)}`;
    }
    i3.toCss = s17;
    function t3(r3, n2, o5, l3 = 255) {
      return (r3 << 24 | n2 << 16 | o5 << 8 | l3) >>> 0;
    }
    i3.toRgba = t3;
    function e3(r3, n2, o5, l3) {
      return { css: i3.toCss(r3, n2, o5, l3), rgba: i3.toRgba(r3, n2, o5, l3) };
    }
    i3.toColor = e3;
  })(j3 ||= {});
  var U;
  ((l3) => {
    function s17(a7, u3) {
      if (J3 = (u3.rgba & 255) / 255, J3 === 1) return { css: u3.css, rgba: u3.rgba };
      let h4 = u3.rgba >> 24 & 255, c3 = u3.rgba >> 16 & 255, d2 = u3.rgba >> 8 & 255, _5 = a7.rgba >> 24 & 255, p3 = a7.rgba >> 16 & 255, m3 = a7.rgba >> 8 & 255;
      ue2 = _5 + Math.round((h4 - _5) * J3), he = p3 + Math.round((c3 - p3) * J3), de = m3 + Math.round((d2 - m3) * J3);
      let f4 = j3.toCss(ue2, he, de), A3 = j3.toRgba(ue2, he, de);
      return { css: f4, rgba: A3 };
    }
    l3.blend = s17;
    function t3(a7) {
      return (a7.rgba & 255) === 255;
    }
    l3.isOpaque = t3;
    function e3(a7, u3, h4) {
      let c3 = $r.ensureContrastRatio(a7.rgba, u3.rgba, h4);
      if (c3) return j3.toColor(c3 >> 24 & 255, c3 >> 16 & 255, c3 >> 8 & 255);
    }
    l3.ensureContrastRatio = e3;
    function i3(a7) {
      let u3 = (a7.rgba | 255) >>> 0;
      return [ue2, he, de] = $r.toChannels(u3), { css: j3.toCss(ue2, he, de), rgba: u3 };
    }
    l3.opaque = i3;
    function r3(a7, u3) {
      return J3 = Math.round(u3 * 255), [ue2, he, de] = $r.toChannels(a7.rgba), { css: j3.toCss(ue2, he, de, J3), rgba: j3.toRgba(ue2, he, de, J3) };
    }
    l3.opacity = r3;
    function n2(a7, u3) {
      return J3 = a7.rgba & 255, r3(a7, J3 * u3 / 255);
    }
    l3.multiplyOpacity = n2;
    function o5(a7) {
      return [a7.rgba >> 24 & 255, a7.rgba >> 16 & 255, a7.rgba >> 8 & 255];
    }
    l3.toColorRGB = o5;
  })(U ||= {});
  var z3;
  ((i3) => {
    let s17, t3;
    try {
      let r3 = document.createElement("canvas");
      r3.width = 1, r3.height = 1;
      let n2 = r3.getContext("2d", { willReadFrequently: true });
      n2 && (s17 = n2, s17.globalCompositeOperation = "copy", t3 = s17.createLinearGradient(0, 0, 1, 1));
    } catch {
    }
    function e3(r3) {
      if (r3.match(/#[\da-f]{3,8}/i)) switch (r3.length) {
        case 4:
          return ue2 = parseInt(r3.slice(1, 2).repeat(2), 16), he = parseInt(r3.slice(2, 3).repeat(2), 16), de = parseInt(r3.slice(3, 4).repeat(2), 16), j3.toColor(ue2, he, de);
        case 5:
          return ue2 = parseInt(r3.slice(1, 2).repeat(2), 16), he = parseInt(r3.slice(2, 3).repeat(2), 16), de = parseInt(r3.slice(3, 4).repeat(2), 16), J3 = parseInt(r3.slice(4, 5).repeat(2), 16), j3.toColor(ue2, he, de, J3);
        case 7:
          return { css: r3, rgba: (parseInt(r3.slice(1), 16) << 8 | 255) >>> 0 };
        case 9:
          return { css: r3, rgba: parseInt(r3.slice(1), 16) >>> 0 };
      }
      let n2 = r3.match(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*(0|1|\d?\.(\d+))\s*)?\)/);
      if (n2) return ue2 = parseInt(n2[1]), he = parseInt(n2[2]), de = parseInt(n2[3]), J3 = Math.round((n2[5] === void 0 ? 1 : parseFloat(n2[5])) * 255), j3.toColor(ue2, he, de, J3);
      if (!s17 || !t3) throw new Error("css.toColor: Unsupported css format");
      if (s17.fillStyle = t3, s17.fillStyle = r3, typeof s17.fillStyle != "string") throw new Error("css.toColor: Unsupported css format");
      if (s17.fillRect(0, 0, 1, 1), [ue2, he, de, J3] = s17.getImageData(0, 0, 1, 1).data, J3 !== 255) throw new Error("css.toColor: Unsupported css format");
      return { rgba: j3.toRgba(ue2, he, de, J3), css: r3 };
    }
    i3.toColor = e3;
  })(z3 ||= {});
  var ve;
  ((e3) => {
    function s17(i3) {
      return t3(i3 >> 16 & 255, i3 >> 8 & 255, i3 & 255);
    }
    e3.relativeLuminance = s17;
    function t3(i3, r3, n2) {
      let o5 = i3 / 255, l3 = r3 / 255, a7 = n2 / 255, u3 = o5 <= 0.03928 ? o5 / 12.92 : Math.pow((o5 + 0.055) / 1.055, 2.4), h4 = l3 <= 0.03928 ? l3 / 12.92 : Math.pow((l3 + 0.055) / 1.055, 2.4), c3 = a7 <= 0.03928 ? a7 / 12.92 : Math.pow((a7 + 0.055) / 1.055, 2.4);
      return u3 * 0.2126 + h4 * 0.7152 + c3 * 0.0722;
    }
    e3.relativeLuminance2 = t3;
  })(ve ||= {});
  var $r;
  ((n2) => {
    function s17(o5, l3) {
      if (J3 = (l3 & 255) / 255, J3 === 1) return l3;
      let a7 = l3 >> 24 & 255, u3 = l3 >> 16 & 255, h4 = l3 >> 8 & 255, c3 = o5 >> 24 & 255, d2 = o5 >> 16 & 255, _5 = o5 >> 8 & 255;
      return ue2 = c3 + Math.round((a7 - c3) * J3), he = d2 + Math.round((u3 - d2) * J3), de = _5 + Math.round((h4 - _5) * J3), j3.toRgba(ue2, he, de);
    }
    n2.blend = s17;
    function t3(o5, l3, a7) {
      let u3 = ve.relativeLuminance(o5 >> 8), h4 = ve.relativeLuminance(l3 >> 8);
      if (Xe2(u3, h4) < a7) {
        if (h4 < u3) {
          let p3 = e3(o5, l3, a7), m3 = Xe2(u3, ve.relativeLuminance(p3 >> 8));
          if (m3 < a7) {
            let f4 = i3(o5, l3, a7), A3 = Xe2(u3, ve.relativeLuminance(f4 >> 8));
            return m3 > A3 ? p3 : f4;
          }
          return p3;
        }
        let d2 = i3(o5, l3, a7), _5 = Xe2(u3, ve.relativeLuminance(d2 >> 8));
        if (_5 < a7) {
          let p3 = e3(o5, l3, a7), m3 = Xe2(u3, ve.relativeLuminance(p3 >> 8));
          return _5 > m3 ? d2 : p3;
        }
        return d2;
      }
    }
    n2.ensureContrastRatio = t3;
    function e3(o5, l3, a7) {
      let u3 = o5 >> 24 & 255, h4 = o5 >> 16 & 255, c3 = o5 >> 8 & 255, d2 = l3 >> 24 & 255, _5 = l3 >> 16 & 255, p3 = l3 >> 8 & 255, m3 = Xe2(ve.relativeLuminance2(d2, _5, p3), ve.relativeLuminance2(u3, h4, c3));
      for (; m3 < a7 && (d2 > 0 || _5 > 0 || p3 > 0); ) d2 -= Math.max(0, Math.ceil(d2 * 0.1)), _5 -= Math.max(0, Math.ceil(_5 * 0.1)), p3 -= Math.max(0, Math.ceil(p3 * 0.1)), m3 = Xe2(ve.relativeLuminance2(d2, _5, p3), ve.relativeLuminance2(u3, h4, c3));
      return (d2 << 24 | _5 << 16 | p3 << 8 | 255) >>> 0;
    }
    n2.reduceLuminance = e3;
    function i3(o5, l3, a7) {
      let u3 = o5 >> 24 & 255, h4 = o5 >> 16 & 255, c3 = o5 >> 8 & 255, d2 = l3 >> 24 & 255, _5 = l3 >> 16 & 255, p3 = l3 >> 8 & 255, m3 = Xe2(ve.relativeLuminance2(d2, _5, p3), ve.relativeLuminance2(u3, h4, c3));
      for (; m3 < a7 && (d2 < 255 || _5 < 255 || p3 < 255); ) d2 = Math.min(255, d2 + Math.ceil((255 - d2) * 0.1)), _5 = Math.min(255, _5 + Math.ceil((255 - _5) * 0.1)), p3 = Math.min(255, p3 + Math.ceil((255 - p3) * 0.1)), m3 = Xe2(ve.relativeLuminance2(d2, _5, p3), ve.relativeLuminance2(u3, h4, c3));
      return (d2 << 24 | _5 << 16 | p3 << 8 | 255) >>> 0;
    }
    n2.increaseLuminance = i3;
    function r3(o5) {
      return [o5 >> 24 & 255, o5 >> 16 & 255, o5 >> 8 & 255, o5 & 255];
    }
    n2.toChannels = r3;
  })($r ||= {});
  function vt2(s17) {
    let t3 = s17.toString(16);
    return t3.length < 2 ? "0" + t3 : t3;
  }
  function Xe2(s17, t3) {
    return s17 < t3 ? (t3 + 0.05) / (s17 + 0.05) : (s17 + 0.05) / (t3 + 0.05);
  }
  var Vr = class extends De2 {
    constructor(e3, i3, r3) {
      super();
      this.content = 0;
      this.combinedData = "";
      this.fg = e3.fg, this.bg = e3.bg, this.combinedData = i3, this._width = r3;
    }
    isCombined() {
      return 2097152;
    }
    getWidth() {
      return this._width;
    }
    getChars() {
      return this.combinedData;
    }
    getCode() {
      return 2097151;
    }
    setFromCharData(e3) {
      throw new Error("not implemented");
    }
    getAsCharData() {
      return [this.fg, this.getChars(), this.getWidth(), this.getCode()];
    }
  };
  var ct2 = class {
    constructor(t3) {
      this._bufferService = t3;
      this._characterJoiners = [];
      this._nextCharacterJoinerId = 0;
      this._workCell = new q2();
    }
    register(t3) {
      let e3 = { id: this._nextCharacterJoinerId++, handler: t3 };
      return this._characterJoiners.push(e3), e3.id;
    }
    deregister(t3) {
      for (let e3 = 0; e3 < this._characterJoiners.length; e3++) if (this._characterJoiners[e3].id === t3) return this._characterJoiners.splice(e3, 1), true;
      return false;
    }
    getJoinedCharacters(t3) {
      if (this._characterJoiners.length === 0) return [];
      let e3 = this._bufferService.buffer.lines.get(t3);
      if (!e3 || e3.length === 0) return [];
      let i3 = [], r3 = e3.translateToString(true), n2 = 0, o5 = 0, l3 = 0, a7 = e3.getFg(0), u3 = e3.getBg(0);
      for (let h4 = 0; h4 < e3.getTrimmedLength(); h4++) if (e3.loadCell(h4, this._workCell), this._workCell.getWidth() !== 0) {
        if (this._workCell.fg !== a7 || this._workCell.bg !== u3) {
          if (h4 - n2 > 1) {
            let c3 = this._getJoinedRanges(r3, l3, o5, e3, n2);
            for (let d2 = 0; d2 < c3.length; d2++) i3.push(c3[d2]);
          }
          n2 = h4, l3 = o5, a7 = this._workCell.fg, u3 = this._workCell.bg;
        }
        o5 += this._workCell.getChars().length || we2.length;
      }
      if (this._bufferService.cols - n2 > 1) {
        let h4 = this._getJoinedRanges(r3, l3, o5, e3, n2);
        for (let c3 = 0; c3 < h4.length; c3++) i3.push(h4[c3]);
      }
      return i3;
    }
    _getJoinedRanges(t3, e3, i3, r3, n2) {
      let o5 = t3.substring(e3, i3), l3 = [];
      try {
        l3 = this._characterJoiners[0].handler(o5);
      } catch (a7) {
        console.error(a7);
      }
      for (let a7 = 1; a7 < this._characterJoiners.length; a7++) try {
        let u3 = this._characterJoiners[a7].handler(o5);
        for (let h4 = 0; h4 < u3.length; h4++) ct2._mergeRanges(l3, u3[h4]);
      } catch (u3) {
        console.error(u3);
      }
      return this._stringRangesToCellRanges(l3, r3, n2), l3;
    }
    _stringRangesToCellRanges(t3, e3, i3) {
      let r3 = 0, n2 = false, o5 = 0, l3 = t3[r3];
      if (l3) {
        for (let a7 = i3; a7 < this._bufferService.cols; a7++) {
          let u3 = e3.getWidth(a7), h4 = e3.getString(a7).length || we2.length;
          if (u3 !== 0) {
            if (!n2 && l3[0] <= o5 && (l3[0] = a7, n2 = true), l3[1] <= o5) {
              if (l3[1] = a7, l3 = t3[++r3], !l3) break;
              l3[0] <= o5 ? (l3[0] = a7, n2 = true) : n2 = false;
            }
            o5 += h4;
          }
        }
        l3 && (l3[1] = this._bufferService.cols);
      }
    }
    static _mergeRanges(t3, e3) {
      let i3 = false;
      for (let r3 = 0; r3 < t3.length; r3++) {
        let n2 = t3[r3];
        if (i3) {
          if (e3[1] <= n2[0]) return t3[r3 - 1][1] = e3[1], t3;
          if (e3[1] <= n2[1]) return t3[r3 - 1][1] = Math.max(e3[1], n2[1]), t3.splice(r3, 1), t3;
          t3.splice(r3, 1), r3--;
        } else {
          if (e3[1] <= n2[0]) return t3.splice(r3, 0, e3), t3;
          if (e3[1] <= n2[1]) return n2[0] = Math.min(e3[0], n2[0]), t3;
          e3[0] < n2[1] && (n2[0] = Math.min(e3[0], n2[0]), i3 = true);
          continue;
        }
      }
      return i3 ? t3[t3.length - 1][1] = e3[1] : t3.push(e3), t3;
    }
  };
  ct2 = M([S2(0, F2)], ct2);
  function Oa(s17) {
    return 57508 <= s17 && s17 <= 57558;
  }
  function Ba(s17) {
    return 9472 <= s17 && s17 <= 9631;
  }
  function $o(s17) {
    return Oa(s17) || Ba(s17);
  }
  function Vo() {
    return { css: { canvas: qr(), cell: qr() }, device: { canvas: qr(), cell: qr(), char: { width: 0, height: 0, left: 0, top: 0 } } };
  }
  function qr() {
    return { width: 0, height: 0 };
  }
  var Vt2 = class {
    constructor(t3, e3, i3, r3, n2, o5, l3) {
      this._document = t3;
      this._characterJoinerService = e3;
      this._optionsService = i3;
      this._coreBrowserService = r3;
      this._coreService = n2;
      this._decorationService = o5;
      this._themeService = l3;
      this._workCell = new q2();
      this._columnSelectMode = false;
      this.defaultSpacing = 0;
    }
    handleSelectionChanged(t3, e3, i3) {
      this._selectionStart = t3, this._selectionEnd = e3, this._columnSelectMode = i3;
    }
    createRow(t3, e3, i3, r3, n2, o5, l3, a7, u3, h4, c3) {
      let d2 = [], _5 = this._characterJoinerService.getJoinedCharacters(e3), p3 = this._themeService.colors, m3 = t3.getNoBgTrimmedLength();
      i3 && m3 < o5 + 1 && (m3 = o5 + 1);
      let f4, A3 = 0, R = "", O4 = 0, I2 = 0, k2 = 0, P3 = 0, oe = false, Me2 = 0, Pe2 = false, Ke2 = 0, di = 0, V3 = [], Qe2 = h4 !== -1 && c3 !== -1;
      for (let y3 = 0; y3 < m3; y3++) {
        t3.loadCell(y3, this._workCell);
        let T2 = this._workCell.getWidth();
        if (T2 === 0) continue;
        let g4 = false, w3 = y3 >= di, E2 = y3, x3 = this._workCell;
        if (_5.length > 0 && y3 === _5[0][0] && w3) {
          let W = _5.shift(), An2 = this._isCellInSelection(W[0], e3);
          for (O4 = W[0] + 1; O4 < W[1]; O4++) w3 &&= An2 === this._isCellInSelection(O4, e3);
          w3 &&= !i3 || o5 < W[0] || o5 >= W[1], w3 ? (g4 = true, x3 = new Vr(this._workCell, t3.translateToString(true, W[0], W[1]), W[1] - W[0]), E2 = W[1] - 1, T2 = x3.getWidth()) : di = W[1];
        }
        let N2 = this._isCellInSelection(y3, e3), Z2 = i3 && y3 === o5, te2 = Qe2 && y3 >= h4 && y3 <= c3, Oe2 = false;
        this._decorationService.forEachDecorationAtCell(y3, e3, void 0, (W) => {
          Oe2 = true;
        });
        let ze2 = x3.getChars() || we2;
        if (ze2 === " " && (x3.isUnderline() || x3.isOverline()) && (ze2 = "\xA0"), Ke2 = T2 * a7 - u3.get(ze2, x3.isBold(), x3.isItalic()), !f4) f4 = this._document.createElement("span");
        else if (A3 && (N2 && Pe2 || !N2 && !Pe2 && x3.bg === I2) && (N2 && Pe2 && p3.selectionForeground || x3.fg === k2) && x3.extended.ext === P3 && te2 === oe && Ke2 === Me2 && !Z2 && !g4 && !Oe2 && w3) {
          x3.isInvisible() ? R += we2 : R += ze2, A3++;
          continue;
        } else A3 && (f4.textContent = R), f4 = this._document.createElement("span"), A3 = 0, R = "";
        if (I2 = x3.bg, k2 = x3.fg, P3 = x3.extended.ext, oe = te2, Me2 = Ke2, Pe2 = N2, g4 && o5 >= y3 && o5 <= E2 && (o5 = y3), !this._coreService.isCursorHidden && Z2 && this._coreService.isCursorInitialized) {
          if (V3.push("xterm-cursor"), this._coreBrowserService.isFocused) l3 && V3.push("xterm-cursor-blink"), V3.push(r3 === "bar" ? "xterm-cursor-bar" : r3 === "underline" ? "xterm-cursor-underline" : "xterm-cursor-block");
          else if (n2) switch (n2) {
            case "outline":
              V3.push("xterm-cursor-outline");
              break;
            case "block":
              V3.push("xterm-cursor-block");
              break;
            case "bar":
              V3.push("xterm-cursor-bar");
              break;
            case "underline":
              V3.push("xterm-cursor-underline");
              break;
            default:
              break;
          }
        }
        if (x3.isBold() && V3.push("xterm-bold"), x3.isItalic() && V3.push("xterm-italic"), x3.isDim() && V3.push("xterm-dim"), x3.isInvisible() ? R = we2 : R = x3.getChars() || we2, x3.isUnderline() && (V3.push(`xterm-underline-${x3.extended.underlineStyle}`), R === " " && (R = "\xA0"), !x3.isUnderlineColorDefault())) if (x3.isUnderlineColorRGB()) f4.style.textDecorationColor = `rgb(${De2.toColorRGB(x3.getUnderlineColor()).join(",")})`;
        else {
          let W = x3.getUnderlineColor();
          this._optionsService.rawOptions.drawBoldTextInBrightColors && x3.isBold() && W < 8 && (W += 8), f4.style.textDecorationColor = p3.ansi[W].css;
        }
        x3.isOverline() && (V3.push("xterm-overline"), R === " " && (R = "\xA0")), x3.isStrikethrough() && V3.push("xterm-strikethrough"), te2 && (f4.style.textDecoration = "underline");
        let le2 = x3.getFgColor(), et2 = x3.getFgColorMode(), me2 = x3.getBgColor(), ht2 = x3.getBgColorMode(), fi = !!x3.isInverse();
        if (fi) {
          let W = le2;
          le2 = me2, me2 = W;
          let An2 = et2;
          et2 = ht2, ht2 = An2;
        }
        let tt2, Qi, pi = false;
        this._decorationService.forEachDecorationAtCell(y3, e3, void 0, (W) => {
          W.options.layer !== "top" && pi || (W.backgroundColorRGB && (ht2 = 50331648, me2 = W.backgroundColorRGB.rgba >> 8 & 16777215, tt2 = W.backgroundColorRGB), W.foregroundColorRGB && (et2 = 50331648, le2 = W.foregroundColorRGB.rgba >> 8 & 16777215, Qi = W.foregroundColorRGB), pi = W.options.layer === "top");
        }), !pi && N2 && (tt2 = this._coreBrowserService.isFocused ? p3.selectionBackgroundOpaque : p3.selectionInactiveBackgroundOpaque, me2 = tt2.rgba >> 8 & 16777215, ht2 = 50331648, pi = true, p3.selectionForeground && (et2 = 50331648, le2 = p3.selectionForeground.rgba >> 8 & 16777215, Qi = p3.selectionForeground)), pi && V3.push("xterm-decoration-top");
        let it2;
        switch (ht2) {
          case 16777216:
          case 33554432:
            it2 = p3.ansi[me2], V3.push(`xterm-bg-${me2}`);
            break;
          case 50331648:
            it2 = j3.toColor(me2 >> 16, me2 >> 8 & 255, me2 & 255), this._addStyle(f4, `background-color:#${qo((me2 >>> 0).toString(16), "0", 6)}`);
            break;
          case 0:
          default:
            fi ? (it2 = p3.foreground, V3.push(`xterm-bg-${257}`)) : it2 = p3.background;
        }
        switch (tt2 || x3.isDim() && (tt2 = U.multiplyOpacity(it2, 0.5)), et2) {
          case 16777216:
          case 33554432:
            x3.isBold() && le2 < 8 && this._optionsService.rawOptions.drawBoldTextInBrightColors && (le2 += 8), this._applyMinimumContrast(f4, it2, p3.ansi[le2], x3, tt2, void 0) || V3.push(`xterm-fg-${le2}`);
            break;
          case 50331648:
            let W = j3.toColor(le2 >> 16 & 255, le2 >> 8 & 255, le2 & 255);
            this._applyMinimumContrast(f4, it2, W, x3, tt2, Qi) || this._addStyle(f4, `color:#${qo(le2.toString(16), "0", 6)}`);
            break;
          case 0:
          default:
            this._applyMinimumContrast(f4, it2, p3.foreground, x3, tt2, Qi) || fi && V3.push(`xterm-fg-${257}`);
        }
        V3.length && (f4.className = V3.join(" "), V3.length = 0), !Z2 && !g4 && !Oe2 && w3 ? A3++ : f4.textContent = R, Ke2 !== this.defaultSpacing && (f4.style.letterSpacing = `${Ke2}px`), d2.push(f4), y3 = E2;
      }
      return f4 && A3 && (f4.textContent = R), d2;
    }
    _applyMinimumContrast(t3, e3, i3, r3, n2, o5) {
      if (this._optionsService.rawOptions.minimumContrastRatio === 1 || $o(r3.getCode())) return false;
      let l3 = this._getContrastCache(r3), a7;
      if (!n2 && !o5 && (a7 = l3.getColor(e3.rgba, i3.rgba)), a7 === void 0) {
        let u3 = this._optionsService.rawOptions.minimumContrastRatio / (r3.isDim() ? 2 : 1);
        a7 = U.ensureContrastRatio(n2 || e3, o5 || i3, u3), l3.setColor((n2 || e3).rgba, (o5 || i3).rgba, a7 ?? null);
      }
      return a7 ? (this._addStyle(t3, `color:${a7.css}`), true) : false;
    }
    _getContrastCache(t3) {
      return t3.isDim() ? this._themeService.colors.halfContrastCache : this._themeService.colors.contrastCache;
    }
    _addStyle(t3, e3) {
      t3.setAttribute("style", `${t3.getAttribute("style") || ""}${e3};`);
    }
    _isCellInSelection(t3, e3) {
      let i3 = this._selectionStart, r3 = this._selectionEnd;
      return !i3 || !r3 ? false : this._columnSelectMode ? i3[0] <= r3[0] ? t3 >= i3[0] && e3 >= i3[1] && t3 < r3[0] && e3 <= r3[1] : t3 < i3[0] && e3 >= i3[1] && t3 >= r3[0] && e3 <= r3[1] : e3 > i3[1] && e3 < r3[1] || i3[1] === r3[1] && e3 === i3[1] && t3 >= i3[0] && t3 < r3[0] || i3[1] < r3[1] && e3 === r3[1] && t3 < r3[0] || i3[1] < r3[1] && e3 === i3[1] && t3 >= i3[0];
    }
  };
  Vt2 = M([S2(1, or2), S2(2, H3), S2(3, ae), S2(4, ge2), S2(5, Be2), S2(6, Re2)], Vt2);
  function qo(s17, t3, e3) {
    for (; s17.length < e3; ) s17 = t3 + s17;
    return s17;
  }
  var Yr = class {
    constructor(t3, e3) {
      this._flat = new Float32Array(256);
      this._font = "";
      this._fontSize = 0;
      this._weight = "normal";
      this._weightBold = "bold";
      this._measureElements = [];
      this._container = t3.createElement("div"), this._container.classList.add("xterm-width-cache-measure-container"), this._container.setAttribute("aria-hidden", "true"), this._container.style.whiteSpace = "pre", this._container.style.fontKerning = "none";
      let i3 = t3.createElement("span");
      i3.classList.add("xterm-char-measure-element");
      let r3 = t3.createElement("span");
      r3.classList.add("xterm-char-measure-element"), r3.style.fontWeight = "bold";
      let n2 = t3.createElement("span");
      n2.classList.add("xterm-char-measure-element"), n2.style.fontStyle = "italic";
      let o5 = t3.createElement("span");
      o5.classList.add("xterm-char-measure-element"), o5.style.fontWeight = "bold", o5.style.fontStyle = "italic", this._measureElements = [i3, r3, n2, o5], this._container.appendChild(i3), this._container.appendChild(r3), this._container.appendChild(n2), this._container.appendChild(o5), e3.appendChild(this._container), this.clear();
    }
    dispose() {
      this._container.remove(), this._measureElements.length = 0, this._holey = void 0;
    }
    clear() {
      this._flat.fill(-9999), this._holey = /* @__PURE__ */ new Map();
    }
    setFont(t3, e3, i3, r3) {
      t3 === this._font && e3 === this._fontSize && i3 === this._weight && r3 === this._weightBold || (this._font = t3, this._fontSize = e3, this._weight = i3, this._weightBold = r3, this._container.style.fontFamily = this._font, this._container.style.fontSize = `${this._fontSize}px`, this._measureElements[0].style.fontWeight = `${i3}`, this._measureElements[1].style.fontWeight = `${r3}`, this._measureElements[2].style.fontWeight = `${i3}`, this._measureElements[3].style.fontWeight = `${r3}`, this.clear());
    }
    get(t3, e3, i3) {
      let r3 = 0;
      if (!e3 && !i3 && t3.length === 1 && (r3 = t3.charCodeAt(0)) < 256) {
        if (this._flat[r3] !== -9999) return this._flat[r3];
        let l3 = this._measure(t3, 0);
        return l3 > 0 && (this._flat[r3] = l3), l3;
      }
      let n2 = t3;
      e3 && (n2 += "B"), i3 && (n2 += "I");
      let o5 = this._holey.get(n2);
      if (o5 === void 0) {
        let l3 = 0;
        e3 && (l3 |= 1), i3 && (l3 |= 2), o5 = this._measure(t3, l3), o5 > 0 && this._holey.set(n2, o5);
      }
      return o5;
    }
    _measure(t3, e3) {
      let i3 = this._measureElements[e3];
      return i3.textContent = t3.repeat(32), i3.offsetWidth / 32;
    }
  };
  var ms = class {
    constructor() {
      this.clear();
    }
    clear() {
      this.hasSelection = false, this.columnSelectMode = false, this.viewportStartRow = 0, this.viewportEndRow = 0, this.viewportCappedStartRow = 0, this.viewportCappedEndRow = 0, this.startCol = 0, this.endCol = 0, this.selectionStart = void 0, this.selectionEnd = void 0;
    }
    update(t3, e3, i3, r3 = false) {
      if (this.selectionStart = e3, this.selectionEnd = i3, !e3 || !i3 || e3[0] === i3[0] && e3[1] === i3[1]) {
        this.clear();
        return;
      }
      let n2 = t3.buffers.active.ydisp, o5 = e3[1] - n2, l3 = i3[1] - n2, a7 = Math.max(o5, 0), u3 = Math.min(l3, t3.rows - 1);
      if (a7 >= t3.rows || u3 < 0) {
        this.clear();
        return;
      }
      this.hasSelection = true, this.columnSelectMode = r3, this.viewportStartRow = o5, this.viewportEndRow = l3, this.viewportCappedStartRow = a7, this.viewportCappedEndRow = u3, this.startCol = e3[0], this.endCol = i3[0];
    }
    isCellSelected(t3, e3, i3) {
      return this.hasSelection ? (i3 -= t3.buffer.active.viewportY, this.columnSelectMode ? this.startCol <= this.endCol ? e3 >= this.startCol && i3 >= this.viewportCappedStartRow && e3 < this.endCol && i3 <= this.viewportCappedEndRow : e3 < this.startCol && i3 >= this.viewportCappedStartRow && e3 >= this.endCol && i3 <= this.viewportCappedEndRow : i3 > this.viewportStartRow && i3 < this.viewportEndRow || this.viewportStartRow === this.viewportEndRow && i3 === this.viewportStartRow && e3 >= this.startCol && e3 < this.endCol || this.viewportStartRow < this.viewportEndRow && i3 === this.viewportEndRow && e3 < this.endCol || this.viewportStartRow < this.viewportEndRow && i3 === this.viewportStartRow && e3 >= this.startCol) : false;
    }
  };
  function Yo() {
    return new ms();
  }
  var _s = "xterm-dom-renderer-owner-";
  var Le2 = "xterm-rows";
  var jr = "xterm-fg-";
  var jo = "xterm-bg-";
  var ki = "xterm-focus";
  var Xr = "xterm-selection";
  var Na = 1;
  var Yt2 = class extends D4 {
    constructor(e3, i3, r3, n2, o5, l3, a7, u3, h4, c3, d2, _5, p3, m3) {
      super();
      this._terminal = e3;
      this._document = i3;
      this._element = r3;
      this._screenElement = n2;
      this._viewportElement = o5;
      this._helperContainer = l3;
      this._linkifier2 = a7;
      this._charSizeService = h4;
      this._optionsService = c3;
      this._bufferService = d2;
      this._coreService = _5;
      this._coreBrowserService = p3;
      this._themeService = m3;
      this._terminalClass = Na++;
      this._rowElements = [];
      this._selectionRenderModel = Yo();
      this.onRequestRedraw = this._register(new v3()).event;
      this._rowContainer = this._document.createElement("div"), this._rowContainer.classList.add(Le2), this._rowContainer.style.lineHeight = "normal", this._rowContainer.setAttribute("aria-hidden", "true"), this._refreshRowElements(this._bufferService.cols, this._bufferService.rows), this._selectionContainer = this._document.createElement("div"), this._selectionContainer.classList.add(Xr), this._selectionContainer.setAttribute("aria-hidden", "true"), this.dimensions = Vo(), this._updateDimensions(), this._register(this._optionsService.onOptionChange(() => this._handleOptionsChanged())), this._register(this._themeService.onChangeColors((f4) => this._injectCss(f4))), this._injectCss(this._themeService.colors), this._rowFactory = u3.createInstance(Vt2, document), this._element.classList.add(_s + this._terminalClass), this._screenElement.appendChild(this._rowContainer), this._screenElement.appendChild(this._selectionContainer), this._register(this._linkifier2.onShowLinkUnderline((f4) => this._handleLinkHover(f4))), this._register(this._linkifier2.onHideLinkUnderline((f4) => this._handleLinkLeave(f4))), this._register(C3(() => {
        this._element.classList.remove(_s + this._terminalClass), this._rowContainer.remove(), this._selectionContainer.remove(), this._widthCache.dispose(), this._themeStyleElement.remove(), this._dimensionsStyleElement.remove();
      })), this._widthCache = new Yr(this._document, this._helperContainer), this._widthCache.setFont(this._optionsService.rawOptions.fontFamily, this._optionsService.rawOptions.fontSize, this._optionsService.rawOptions.fontWeight, this._optionsService.rawOptions.fontWeightBold), this._setDefaultSpacing();
    }
    _updateDimensions() {
      let e3 = this._coreBrowserService.dpr;
      this.dimensions.device.char.width = this._charSizeService.width * e3, this.dimensions.device.char.height = Math.ceil(this._charSizeService.height * e3), this.dimensions.device.cell.width = this.dimensions.device.char.width + Math.round(this._optionsService.rawOptions.letterSpacing), this.dimensions.device.cell.height = Math.floor(this.dimensions.device.char.height * this._optionsService.rawOptions.lineHeight), this.dimensions.device.char.left = 0, this.dimensions.device.char.top = 0, this.dimensions.device.canvas.width = this.dimensions.device.cell.width * this._bufferService.cols, this.dimensions.device.canvas.height = this.dimensions.device.cell.height * this._bufferService.rows, this.dimensions.css.canvas.width = Math.round(this.dimensions.device.canvas.width / e3), this.dimensions.css.canvas.height = Math.round(this.dimensions.device.canvas.height / e3), this.dimensions.css.cell.width = this.dimensions.css.canvas.width / this._bufferService.cols, this.dimensions.css.cell.height = this.dimensions.css.canvas.height / this._bufferService.rows;
      for (let r3 of this._rowElements) r3.style.width = `${this.dimensions.css.canvas.width}px`, r3.style.height = `${this.dimensions.css.cell.height}px`, r3.style.lineHeight = `${this.dimensions.css.cell.height}px`, r3.style.overflow = "hidden";
      this._dimensionsStyleElement || (this._dimensionsStyleElement = this._document.createElement("style"), this._screenElement.appendChild(this._dimensionsStyleElement));
      let i3 = `${this._terminalSelector} .${Le2} span { display: inline-block; height: 100%; vertical-align: top;}`;
      this._dimensionsStyleElement.textContent = i3, this._selectionContainer.style.height = this._viewportElement.style.height, this._screenElement.style.width = `${this.dimensions.css.canvas.width}px`, this._screenElement.style.height = `${this.dimensions.css.canvas.height}px`;
    }
    _injectCss(e3) {
      this._themeStyleElement || (this._themeStyleElement = this._document.createElement("style"), this._screenElement.appendChild(this._themeStyleElement));
      let i3 = `${this._terminalSelector} .${Le2} { pointer-events: none; color: ${e3.foreground.css}; font-family: ${this._optionsService.rawOptions.fontFamily}; font-size: ${this._optionsService.rawOptions.fontSize}px; font-kerning: none; white-space: pre}`;
      i3 += `${this._terminalSelector} .${Le2} .xterm-dim { color: ${U.multiplyOpacity(e3.foreground, 0.5).css};}`, i3 += `${this._terminalSelector} span:not(.xterm-bold) { font-weight: ${this._optionsService.rawOptions.fontWeight};}${this._terminalSelector} span.xterm-bold { font-weight: ${this._optionsService.rawOptions.fontWeightBold};}${this._terminalSelector} span.xterm-italic { font-style: italic;}`;
      let r3 = `blink_underline_${this._terminalClass}`, n2 = `blink_bar_${this._terminalClass}`, o5 = `blink_block_${this._terminalClass}`;
      i3 += `@keyframes ${r3} { 50% {  border-bottom-style: hidden; }}`, i3 += `@keyframes ${n2} { 50% {  box-shadow: none; }}`, i3 += `@keyframes ${o5} { 0% {  background-color: ${e3.cursor.css};  color: ${e3.cursorAccent.css}; } 50% {  background-color: inherit;  color: ${e3.cursor.css}; }}`, i3 += `${this._terminalSelector} .${Le2}.${ki} .xterm-cursor.xterm-cursor-blink.xterm-cursor-underline { animation: ${r3} 1s step-end infinite;}${this._terminalSelector} .${Le2}.${ki} .xterm-cursor.xterm-cursor-blink.xterm-cursor-bar { animation: ${n2} 1s step-end infinite;}${this._terminalSelector} .${Le2}.${ki} .xterm-cursor.xterm-cursor-blink.xterm-cursor-block { animation: ${o5} 1s step-end infinite;}${this._terminalSelector} .${Le2} .xterm-cursor.xterm-cursor-block { background-color: ${e3.cursor.css}; color: ${e3.cursorAccent.css};}${this._terminalSelector} .${Le2} .xterm-cursor.xterm-cursor-block:not(.xterm-cursor-blink) { background-color: ${e3.cursor.css} !important; color: ${e3.cursorAccent.css} !important;}${this._terminalSelector} .${Le2} .xterm-cursor.xterm-cursor-outline { outline: 1px solid ${e3.cursor.css}; outline-offset: -1px;}${this._terminalSelector} .${Le2} .xterm-cursor.xterm-cursor-bar { box-shadow: ${this._optionsService.rawOptions.cursorWidth}px 0 0 ${e3.cursor.css} inset;}${this._terminalSelector} .${Le2} .xterm-cursor.xterm-cursor-underline { border-bottom: 1px ${e3.cursor.css}; border-bottom-style: solid; height: calc(100% - 1px);}`, i3 += `${this._terminalSelector} .${Xr} { position: absolute; top: 0; left: 0; z-index: 1; pointer-events: none;}${this._terminalSelector}.focus .${Xr} div { position: absolute; background-color: ${e3.selectionBackgroundOpaque.css};}${this._terminalSelector} .${Xr} div { position: absolute; background-color: ${e3.selectionInactiveBackgroundOpaque.css};}`;
      for (let [l3, a7] of e3.ansi.entries()) i3 += `${this._terminalSelector} .${jr}${l3} { color: ${a7.css}; }${this._terminalSelector} .${jr}${l3}.xterm-dim { color: ${U.multiplyOpacity(a7, 0.5).css}; }${this._terminalSelector} .${jo}${l3} { background-color: ${a7.css}; }`;
      i3 += `${this._terminalSelector} .${jr}${257} { color: ${U.opaque(e3.background).css}; }${this._terminalSelector} .${jr}${257}.xterm-dim { color: ${U.multiplyOpacity(U.opaque(e3.background), 0.5).css}; }${this._terminalSelector} .${jo}${257} { background-color: ${e3.foreground.css}; }`, this._themeStyleElement.textContent = i3;
    }
    _setDefaultSpacing() {
      let e3 = this.dimensions.css.cell.width - this._widthCache.get("W", false, false);
      this._rowContainer.style.letterSpacing = `${e3}px`, this._rowFactory.defaultSpacing = e3;
    }
    handleDevicePixelRatioChange() {
      this._updateDimensions(), this._widthCache.clear(), this._setDefaultSpacing();
    }
    _refreshRowElements(e3, i3) {
      for (let r3 = this._rowElements.length; r3 <= i3; r3++) {
        let n2 = this._document.createElement("div");
        this._rowContainer.appendChild(n2), this._rowElements.push(n2);
      }
      for (; this._rowElements.length > i3; ) this._rowContainer.removeChild(this._rowElements.pop());
    }
    handleResize(e3, i3) {
      this._refreshRowElements(e3, i3), this._updateDimensions(), this.handleSelectionChanged(this._selectionRenderModel.selectionStart, this._selectionRenderModel.selectionEnd, this._selectionRenderModel.columnSelectMode);
    }
    handleCharSizeChanged() {
      this._updateDimensions(), this._widthCache.clear(), this._setDefaultSpacing();
    }
    handleBlur() {
      this._rowContainer.classList.remove(ki), this.renderRows(0, this._bufferService.rows - 1);
    }
    handleFocus() {
      this._rowContainer.classList.add(ki), this.renderRows(this._bufferService.buffer.y, this._bufferService.buffer.y);
    }
    handleSelectionChanged(e3, i3, r3) {
      if (this._selectionContainer.replaceChildren(), this._rowFactory.handleSelectionChanged(e3, i3, r3), this.renderRows(0, this._bufferService.rows - 1), !e3 || !i3 || (this._selectionRenderModel.update(this._terminal, e3, i3, r3), !this._selectionRenderModel.hasSelection)) return;
      let n2 = this._selectionRenderModel.viewportStartRow, o5 = this._selectionRenderModel.viewportEndRow, l3 = this._selectionRenderModel.viewportCappedStartRow, a7 = this._selectionRenderModel.viewportCappedEndRow, u3 = this._document.createDocumentFragment();
      if (r3) {
        let h4 = e3[0] > i3[0];
        u3.appendChild(this._createSelectionElement(l3, h4 ? i3[0] : e3[0], h4 ? e3[0] : i3[0], a7 - l3 + 1));
      } else {
        let h4 = n2 === l3 ? e3[0] : 0, c3 = l3 === o5 ? i3[0] : this._bufferService.cols;
        u3.appendChild(this._createSelectionElement(l3, h4, c3));
        let d2 = a7 - l3 - 1;
        if (u3.appendChild(this._createSelectionElement(l3 + 1, 0, this._bufferService.cols, d2)), l3 !== a7) {
          let _5 = o5 === a7 ? i3[0] : this._bufferService.cols;
          u3.appendChild(this._createSelectionElement(a7, 0, _5));
        }
      }
      this._selectionContainer.appendChild(u3);
    }
    _createSelectionElement(e3, i3, r3, n2 = 1) {
      let o5 = this._document.createElement("div"), l3 = i3 * this.dimensions.css.cell.width, a7 = this.dimensions.css.cell.width * (r3 - i3);
      return l3 + a7 > this.dimensions.css.canvas.width && (a7 = this.dimensions.css.canvas.width - l3), o5.style.height = `${n2 * this.dimensions.css.cell.height}px`, o5.style.top = `${e3 * this.dimensions.css.cell.height}px`, o5.style.left = `${l3}px`, o5.style.width = `${a7}px`, o5;
    }
    handleCursorMove() {
    }
    _handleOptionsChanged() {
      this._updateDimensions(), this._injectCss(this._themeService.colors), this._widthCache.setFont(this._optionsService.rawOptions.fontFamily, this._optionsService.rawOptions.fontSize, this._optionsService.rawOptions.fontWeight, this._optionsService.rawOptions.fontWeightBold), this._setDefaultSpacing();
    }
    clear() {
      for (let e3 of this._rowElements) e3.replaceChildren();
    }
    renderRows(e3, i3) {
      let r3 = this._bufferService.buffer, n2 = r3.ybase + r3.y, o5 = Math.min(r3.x, this._bufferService.cols - 1), l3 = this._coreService.decPrivateModes.cursorBlink ?? this._optionsService.rawOptions.cursorBlink, a7 = this._coreService.decPrivateModes.cursorStyle ?? this._optionsService.rawOptions.cursorStyle, u3 = this._optionsService.rawOptions.cursorInactiveStyle;
      for (let h4 = e3; h4 <= i3; h4++) {
        let c3 = h4 + r3.ydisp, d2 = this._rowElements[h4], _5 = r3.lines.get(c3);
        if (!d2 || !_5) break;
        d2.replaceChildren(...this._rowFactory.createRow(_5, c3, c3 === n2, a7, u3, o5, l3, this.dimensions.css.cell.width, this._widthCache, -1, -1));
      }
    }
    get _terminalSelector() {
      return `.${_s}${this._terminalClass}`;
    }
    _handleLinkHover(e3) {
      this._setCellUnderline(e3.x1, e3.x2, e3.y1, e3.y2, e3.cols, true);
    }
    _handleLinkLeave(e3) {
      this._setCellUnderline(e3.x1, e3.x2, e3.y1, e3.y2, e3.cols, false);
    }
    _setCellUnderline(e3, i3, r3, n2, o5, l3) {
      r3 < 0 && (e3 = 0), n2 < 0 && (i3 = 0);
      let a7 = this._bufferService.rows - 1;
      r3 = Math.max(Math.min(r3, a7), 0), n2 = Math.max(Math.min(n2, a7), 0), o5 = Math.min(o5, this._bufferService.cols);
      let u3 = this._bufferService.buffer, h4 = u3.ybase + u3.y, c3 = Math.min(u3.x, o5 - 1), d2 = this._optionsService.rawOptions.cursorBlink, _5 = this._optionsService.rawOptions.cursorStyle, p3 = this._optionsService.rawOptions.cursorInactiveStyle;
      for (let m3 = r3; m3 <= n2; ++m3) {
        let f4 = m3 + u3.ydisp, A3 = this._rowElements[m3], R = u3.lines.get(f4);
        if (!A3 || !R) break;
        A3.replaceChildren(...this._rowFactory.createRow(R, f4, f4 === h4, _5, p3, c3, d2, this.dimensions.css.cell.width, this._widthCache, l3 ? m3 === r3 ? e3 : 0 : -1, l3 ? (m3 === n2 ? i3 : o5) - 1 : -1));
      }
    }
  };
  Yt2 = M([S2(7, xt2), S2(8, nt2), S2(9, H3), S2(10, F2), S2(11, ge2), S2(12, ae), S2(13, Re2)], Yt2);
  var jt2 = class extends D4 {
    constructor(e3, i3, r3) {
      super();
      this._optionsService = r3;
      this.width = 0;
      this.height = 0;
      this._onCharSizeChange = this._register(new v3());
      this.onCharSizeChange = this._onCharSizeChange.event;
      try {
        this._measureStrategy = this._register(new vs(this._optionsService));
      } catch {
        this._measureStrategy = this._register(new bs(e3, i3, this._optionsService));
      }
      this._register(this._optionsService.onMultipleOptionChange(["fontFamily", "fontSize"], () => this.measure()));
    }
    get hasValidSize() {
      return this.width > 0 && this.height > 0;
    }
    measure() {
      let e3 = this._measureStrategy.measure();
      (e3.width !== this.width || e3.height !== this.height) && (this.width = e3.width, this.height = e3.height, this._onCharSizeChange.fire());
    }
  };
  jt2 = M([S2(2, H3)], jt2);
  var Zr = class extends D4 {
    constructor() {
      super(...arguments);
      this._result = { width: 0, height: 0 };
    }
    _validateAndSet(e3, i3) {
      e3 !== void 0 && e3 > 0 && i3 !== void 0 && i3 > 0 && (this._result.width = e3, this._result.height = i3);
    }
  };
  var bs = class extends Zr {
    constructor(e3, i3, r3) {
      super();
      this._document = e3;
      this._parentElement = i3;
      this._optionsService = r3;
      this._measureElement = this._document.createElement("span"), this._measureElement.classList.add("xterm-char-measure-element"), this._measureElement.textContent = "W".repeat(32), this._measureElement.setAttribute("aria-hidden", "true"), this._measureElement.style.whiteSpace = "pre", this._measureElement.style.fontKerning = "none", this._parentElement.appendChild(this._measureElement);
    }
    measure() {
      return this._measureElement.style.fontFamily = this._optionsService.rawOptions.fontFamily, this._measureElement.style.fontSize = `${this._optionsService.rawOptions.fontSize}px`, this._validateAndSet(Number(this._measureElement.offsetWidth) / 32, Number(this._measureElement.offsetHeight)), this._result;
    }
  };
  var vs = class extends Zr {
    constructor(e3) {
      super();
      this._optionsService = e3;
      this._canvas = new OffscreenCanvas(100, 100), this._ctx = this._canvas.getContext("2d");
      let i3 = this._ctx.measureText("W");
      if (!("width" in i3 && "fontBoundingBoxAscent" in i3 && "fontBoundingBoxDescent" in i3)) throw new Error("Required font metrics not supported");
    }
    measure() {
      this._ctx.font = `${this._optionsService.rawOptions.fontSize}px ${this._optionsService.rawOptions.fontFamily}`;
      let e3 = this._ctx.measureText("W");
      return this._validateAndSet(e3.width, e3.fontBoundingBoxAscent + e3.fontBoundingBoxDescent), this._result;
    }
  };
  var Jr = class extends D4 {
    constructor(e3, i3, r3) {
      super();
      this._textarea = e3;
      this._window = i3;
      this.mainDocument = r3;
      this._isFocused = false;
      this._cachedIsFocused = void 0;
      this._screenDprMonitor = this._register(new gs2(this._window));
      this._onDprChange = this._register(new v3());
      this.onDprChange = this._onDprChange.event;
      this._onWindowChange = this._register(new v3());
      this.onWindowChange = this._onWindowChange.event;
      this._register(this.onWindowChange((n2) => this._screenDprMonitor.setWindow(n2))), this._register($2.forward(this._screenDprMonitor.onDprChange, this._onDprChange)), this._register(L2(this._textarea, "focus", () => this._isFocused = true)), this._register(L2(this._textarea, "blur", () => this._isFocused = false));
    }
    get window() {
      return this._window;
    }
    set window(e3) {
      this._window !== e3 && (this._window = e3, this._onWindowChange.fire(this._window));
    }
    get dpr() {
      return this.window.devicePixelRatio;
    }
    get isFocused() {
      return this._cachedIsFocused === void 0 && (this._cachedIsFocused = this._isFocused && this._textarea.ownerDocument.hasFocus(), queueMicrotask(() => this._cachedIsFocused = void 0)), this._cachedIsFocused;
    }
  };
  var gs2 = class extends D4 {
    constructor(e3) {
      super();
      this._parentWindow = e3;
      this._windowResizeListener = this._register(new ye());
      this._onDprChange = this._register(new v3());
      this.onDprChange = this._onDprChange.event;
      this._outerListener = () => this._setDprAndFireIfDiffers(), this._currentDevicePixelRatio = this._parentWindow.devicePixelRatio, this._updateDpr(), this._setWindowResizeListener(), this._register(C3(() => this.clearListener()));
    }
    setWindow(e3) {
      this._parentWindow = e3, this._setWindowResizeListener(), this._setDprAndFireIfDiffers();
    }
    _setWindowResizeListener() {
      this._windowResizeListener.value = L2(this._parentWindow, "resize", () => this._setDprAndFireIfDiffers());
    }
    _setDprAndFireIfDiffers() {
      this._parentWindow.devicePixelRatio !== this._currentDevicePixelRatio && this._onDprChange.fire(this._parentWindow.devicePixelRatio), this._updateDpr();
    }
    _updateDpr() {
      this._outerListener && (this._resolutionMediaMatchList?.removeListener(this._outerListener), this._currentDevicePixelRatio = this._parentWindow.devicePixelRatio, this._resolutionMediaMatchList = this._parentWindow.matchMedia(`screen and (resolution: ${this._parentWindow.devicePixelRatio}dppx)`), this._resolutionMediaMatchList.addListener(this._outerListener));
    }
    clearListener() {
      !this._resolutionMediaMatchList || !this._outerListener || (this._resolutionMediaMatchList.removeListener(this._outerListener), this._resolutionMediaMatchList = void 0, this._outerListener = void 0);
    }
  };
  var Qr = class extends D4 {
    constructor() {
      super();
      this.linkProviders = [];
      this._register(C3(() => this.linkProviders.length = 0));
    }
    registerLinkProvider(e3) {
      return this.linkProviders.push(e3), { dispose: () => {
        let i3 = this.linkProviders.indexOf(e3);
        i3 !== -1 && this.linkProviders.splice(i3, 1);
      } };
    }
  };
  function Ci(s17, t3, e3) {
    let i3 = e3.getBoundingClientRect(), r3 = s17.getComputedStyle(e3), n2 = parseInt(r3.getPropertyValue("padding-left")), o5 = parseInt(r3.getPropertyValue("padding-top"));
    return [t3.clientX - i3.left - n2, t3.clientY - i3.top - o5];
  }
  function Xo(s17, t3, e3, i3, r3, n2, o5, l3, a7) {
    if (!n2) return;
    let u3 = Ci(s17, t3, e3);
    if (u3) return u3[0] = Math.ceil((u3[0] + (a7 ? o5 / 2 : 0)) / o5), u3[1] = Math.ceil(u3[1] / l3), u3[0] = Math.min(Math.max(u3[0], 1), i3 + (a7 ? 1 : 0)), u3[1] = Math.min(Math.max(u3[1], 1), r3), u3;
  }
  var Xt2 = class {
    constructor(t3, e3) {
      this._renderService = t3;
      this._charSizeService = e3;
    }
    getCoords(t3, e3, i3, r3, n2) {
      return Xo(window, t3, e3, i3, r3, this._charSizeService.hasValidSize, this._renderService.dimensions.css.cell.width, this._renderService.dimensions.css.cell.height, n2);
    }
    getMouseReportCoords(t3, e3) {
      let i3 = Ci(window, t3, e3);
      if (this._charSizeService.hasValidSize) return i3[0] = Math.min(Math.max(i3[0], 0), this._renderService.dimensions.css.canvas.width - 1), i3[1] = Math.min(Math.max(i3[1], 0), this._renderService.dimensions.css.canvas.height - 1), { col: Math.floor(i3[0] / this._renderService.dimensions.css.cell.width), row: Math.floor(i3[1] / this._renderService.dimensions.css.cell.height), x: Math.floor(i3[0]), y: Math.floor(i3[1]) };
    }
  };
  Xt2 = M([S2(0, ce2), S2(1, nt2)], Xt2);
  var en2 = class {
    constructor(t3, e3) {
      this._renderCallback = t3;
      this._coreBrowserService = e3;
      this._refreshCallbacks = [];
    }
    dispose() {
      this._animationFrame && (this._coreBrowserService.window.cancelAnimationFrame(this._animationFrame), this._animationFrame = void 0);
    }
    addRefreshCallback(t3) {
      return this._refreshCallbacks.push(t3), this._animationFrame || (this._animationFrame = this._coreBrowserService.window.requestAnimationFrame(() => this._innerRefresh())), this._animationFrame;
    }
    refresh(t3, e3, i3) {
      this._rowCount = i3, t3 = t3 !== void 0 ? t3 : 0, e3 = e3 !== void 0 ? e3 : this._rowCount - 1, this._rowStart = this._rowStart !== void 0 ? Math.min(this._rowStart, t3) : t3, this._rowEnd = this._rowEnd !== void 0 ? Math.max(this._rowEnd, e3) : e3, !this._animationFrame && (this._animationFrame = this._coreBrowserService.window.requestAnimationFrame(() => this._innerRefresh()));
    }
    _innerRefresh() {
      if (this._animationFrame = void 0, this._rowStart === void 0 || this._rowEnd === void 0 || this._rowCount === void 0) {
        this._runRefreshCallbacks();
        return;
      }
      let t3 = Math.max(this._rowStart, 0), e3 = Math.min(this._rowEnd, this._rowCount - 1);
      this._rowStart = void 0, this._rowEnd = void 0, this._renderCallback(t3, e3), this._runRefreshCallbacks();
    }
    _runRefreshCallbacks() {
      for (let t3 of this._refreshCallbacks) t3(0);
      this._refreshCallbacks = [];
    }
  };
  var tn2 = {};
  Ll(tn2, { getSafariVersion: () => Ha, isChromeOS: () => Ts, isFirefox: () => Ss, isIpad: () => Wa, isIphone: () => Ua, isLegacyEdge: () => Fa, isLinux: () => Bi, isMac: () => Zt2, isNode: () => Mi, isSafari: () => Zo, isWindows: () => Es });
  var Mi = typeof process < "u" && "title" in process;
  var Pi = Mi ? "node" : navigator.userAgent;
  var Oi = Mi ? "node" : navigator.platform;
  var Ss = Pi.includes("Firefox");
  var Fa = Pi.includes("Edge");
  var Zo = /^((?!chrome|android).)*safari/i.test(Pi);
  function Ha() {
    if (!Zo) return 0;
    let s17 = Pi.match(/Version\/(\d+)/);
    return s17 === null || s17.length < 2 ? 0 : parseInt(s17[1]);
  }
  var Zt2 = ["Macintosh", "MacIntel", "MacPPC", "Mac68K"].includes(Oi);
  var Wa = Oi === "iPad";
  var Ua = Oi === "iPhone";
  var Es = ["Windows", "Win16", "Win32", "WinCE"].includes(Oi);
  var Bi = Oi.indexOf("Linux") >= 0;
  var Ts = /\bCrOS\b/.test(Pi);
  var rn2 = class {
    constructor() {
      this._tasks = [];
      this._i = 0;
    }
    enqueue(t3) {
      this._tasks.push(t3), this._start();
    }
    flush() {
      for (; this._i < this._tasks.length; ) this._tasks[this._i]() || this._i++;
      this.clear();
    }
    clear() {
      this._idleCallback && (this._cancelCallback(this._idleCallback), this._idleCallback = void 0), this._i = 0, this._tasks.length = 0;
    }
    _start() {
      this._idleCallback || (this._idleCallback = this._requestCallback(this._process.bind(this)));
    }
    _process(t3) {
      this._idleCallback = void 0;
      let e3 = 0, i3 = 0, r3 = t3.timeRemaining(), n2 = 0;
      for (; this._i < this._tasks.length; ) {
        if (e3 = performance.now(), this._tasks[this._i]() || this._i++, e3 = Math.max(1, performance.now() - e3), i3 = Math.max(e3, i3), n2 = t3.timeRemaining(), i3 * 1.5 > n2) {
          r3 - e3 < -20 && console.warn(`task queue exceeded allotted deadline by ${Math.abs(Math.round(r3 - e3))}ms`), this._start();
          return;
        }
        r3 = n2;
      }
      this.clear();
    }
  };
  var Is = class extends rn2 {
    _requestCallback(t3) {
      return setTimeout(() => t3(this._createDeadline(16)));
    }
    _cancelCallback(t3) {
      clearTimeout(t3);
    }
    _createDeadline(t3) {
      let e3 = performance.now() + t3;
      return { timeRemaining: () => Math.max(0, e3 - performance.now()) };
    }
  };
  var ys = class extends rn2 {
    _requestCallback(t3) {
      return requestIdleCallback(t3);
    }
    _cancelCallback(t3) {
      cancelIdleCallback(t3);
    }
  };
  var Jt2 = !Mi && "requestIdleCallback" in window ? ys : Is;
  var nn2 = class {
    constructor() {
      this._queue = new Jt2();
    }
    set(t3) {
      this._queue.clear(), this._queue.enqueue(t3);
    }
    flush() {
      this._queue.flush();
    }
  };
  var Qt2 = class extends D4 {
    constructor(e3, i3, r3, n2, o5, l3, a7, u3, h4) {
      super();
      this._rowCount = e3;
      this._optionsService = r3;
      this._charSizeService = n2;
      this._coreService = o5;
      this._coreBrowserService = u3;
      this._renderer = this._register(new ye());
      this._pausedResizeTask = new nn2();
      this._observerDisposable = this._register(new ye());
      this._isPaused = false;
      this._needsFullRefresh = false;
      this._isNextRenderRedrawOnly = true;
      this._needsSelectionRefresh = false;
      this._canvasWidth = 0;
      this._canvasHeight = 0;
      this._selectionState = { start: void 0, end: void 0, columnSelectMode: false };
      this._onDimensionsChange = this._register(new v3());
      this.onDimensionsChange = this._onDimensionsChange.event;
      this._onRenderedViewportChange = this._register(new v3());
      this.onRenderedViewportChange = this._onRenderedViewportChange.event;
      this._onRender = this._register(new v3());
      this.onRender = this._onRender.event;
      this._onRefreshRequest = this._register(new v3());
      this.onRefreshRequest = this._onRefreshRequest.event;
      this._renderDebouncer = new en2((c3, d2) => this._renderRows(c3, d2), this._coreBrowserService), this._register(this._renderDebouncer), this._syncOutputHandler = new xs(this._coreBrowserService, this._coreService, () => this._fullRefresh()), this._register(C3(() => this._syncOutputHandler.dispose())), this._register(this._coreBrowserService.onDprChange(() => this.handleDevicePixelRatioChange())), this._register(a7.onResize(() => this._fullRefresh())), this._register(a7.buffers.onBufferActivate(() => this._renderer.value?.clear())), this._register(this._optionsService.onOptionChange(() => this._handleOptionsChanged())), this._register(this._charSizeService.onCharSizeChange(() => this.handleCharSizeChanged())), this._register(l3.onDecorationRegistered(() => this._fullRefresh())), this._register(l3.onDecorationRemoved(() => this._fullRefresh())), this._register(this._optionsService.onMultipleOptionChange(["customGlyphs", "drawBoldTextInBrightColors", "letterSpacing", "lineHeight", "fontFamily", "fontSize", "fontWeight", "fontWeightBold", "minimumContrastRatio", "rescaleOverlappingGlyphs"], () => {
        this.clear(), this.handleResize(a7.cols, a7.rows), this._fullRefresh();
      })), this._register(this._optionsService.onMultipleOptionChange(["cursorBlink", "cursorStyle"], () => this.refreshRows(a7.buffer.y, a7.buffer.y, true))), this._register(h4.onChangeColors(() => this._fullRefresh())), this._registerIntersectionObserver(this._coreBrowserService.window, i3), this._register(this._coreBrowserService.onWindowChange((c3) => this._registerIntersectionObserver(c3, i3)));
    }
    get dimensions() {
      return this._renderer.value.dimensions;
    }
    _registerIntersectionObserver(e3, i3) {
      if ("IntersectionObserver" in e3) {
        let r3 = new e3.IntersectionObserver((n2) => this._handleIntersectionChange(n2[n2.length - 1]), { threshold: 0 });
        r3.observe(i3), this._observerDisposable.value = C3(() => r3.disconnect());
      }
    }
    _handleIntersectionChange(e3) {
      this._isPaused = e3.isIntersecting === void 0 ? e3.intersectionRatio === 0 : !e3.isIntersecting, !this._isPaused && !this._charSizeService.hasValidSize && this._charSizeService.measure(), !this._isPaused && this._needsFullRefresh && (this._pausedResizeTask.flush(), this.refreshRows(0, this._rowCount - 1), this._needsFullRefresh = false);
    }
    refreshRows(e3, i3, r3 = false) {
      if (this._isPaused) {
        this._needsFullRefresh = true;
        return;
      }
      if (this._coreService.decPrivateModes.synchronizedOutput) {
        this._syncOutputHandler.bufferRows(e3, i3);
        return;
      }
      let n2 = this._syncOutputHandler.flush();
      n2 && (e3 = Math.min(e3, n2.start), i3 = Math.max(i3, n2.end)), r3 || (this._isNextRenderRedrawOnly = false), this._renderDebouncer.refresh(e3, i3, this._rowCount);
    }
    _renderRows(e3, i3) {
      if (this._renderer.value) {
        if (this._coreService.decPrivateModes.synchronizedOutput) {
          this._syncOutputHandler.bufferRows(e3, i3);
          return;
        }
        e3 = Math.min(e3, this._rowCount - 1), i3 = Math.min(i3, this._rowCount - 1), this._renderer.value.renderRows(e3, i3), this._needsSelectionRefresh && (this._renderer.value.handleSelectionChanged(this._selectionState.start, this._selectionState.end, this._selectionState.columnSelectMode), this._needsSelectionRefresh = false), this._isNextRenderRedrawOnly || this._onRenderedViewportChange.fire({ start: e3, end: i3 }), this._onRender.fire({ start: e3, end: i3 }), this._isNextRenderRedrawOnly = true;
      }
    }
    resize(e3, i3) {
      this._rowCount = i3, this._fireOnCanvasResize();
    }
    _handleOptionsChanged() {
      this._renderer.value && (this.refreshRows(0, this._rowCount - 1), this._fireOnCanvasResize());
    }
    _fireOnCanvasResize() {
      this._renderer.value && (this._renderer.value.dimensions.css.canvas.width === this._canvasWidth && this._renderer.value.dimensions.css.canvas.height === this._canvasHeight || this._onDimensionsChange.fire(this._renderer.value.dimensions));
    }
    hasRenderer() {
      return !!this._renderer.value;
    }
    setRenderer(e3) {
      this._renderer.value = e3, this._renderer.value && (this._renderer.value.onRequestRedraw((i3) => this.refreshRows(i3.start, i3.end, true)), this._needsSelectionRefresh = true, this._fullRefresh());
    }
    addRefreshCallback(e3) {
      return this._renderDebouncer.addRefreshCallback(e3);
    }
    _fullRefresh() {
      this._isPaused ? this._needsFullRefresh = true : this.refreshRows(0, this._rowCount - 1);
    }
    clearTextureAtlas() {
      this._renderer.value && (this._renderer.value.clearTextureAtlas?.(), this._fullRefresh());
    }
    handleDevicePixelRatioChange() {
      this._charSizeService.measure(), this._renderer.value && (this._renderer.value.handleDevicePixelRatioChange(), this.refreshRows(0, this._rowCount - 1));
    }
    handleResize(e3, i3) {
      this._renderer.value && (this._isPaused ? this._pausedResizeTask.set(() => this._renderer.value?.handleResize(e3, i3)) : this._renderer.value.handleResize(e3, i3), this._fullRefresh());
    }
    handleCharSizeChanged() {
      this._renderer.value?.handleCharSizeChanged();
    }
    handleBlur() {
      this._renderer.value?.handleBlur();
    }
    handleFocus() {
      this._renderer.value?.handleFocus();
    }
    handleSelectionChanged(e3, i3, r3) {
      this._selectionState.start = e3, this._selectionState.end = i3, this._selectionState.columnSelectMode = r3, this._renderer.value?.handleSelectionChanged(e3, i3, r3);
    }
    handleCursorMove() {
      this._renderer.value?.handleCursorMove();
    }
    clear() {
      this._renderer.value?.clear();
    }
  };
  Qt2 = M([S2(2, H3), S2(3, nt2), S2(4, ge2), S2(5, Be2), S2(6, F2), S2(7, ae), S2(8, Re2)], Qt2);
  var xs = class {
    constructor(t3, e3, i3) {
      this._coreBrowserService = t3;
      this._coreService = e3;
      this._onTimeout = i3;
      this._start = 0;
      this._end = 0;
      this._isBuffering = false;
    }
    bufferRows(t3, e3) {
      this._isBuffering ? (this._start = Math.min(this._start, t3), this._end = Math.max(this._end, e3)) : (this._start = t3, this._end = e3, this._isBuffering = true), this._timeout === void 0 && (this._timeout = this._coreBrowserService.window.setTimeout(() => {
        this._timeout = void 0, this._coreService.decPrivateModes.synchronizedOutput = false, this._onTimeout();
      }, 1e3));
    }
    flush() {
      if (this._timeout !== void 0 && (this._coreBrowserService.window.clearTimeout(this._timeout), this._timeout = void 0), !this._isBuffering) return;
      let t3 = { start: this._start, end: this._end };
      return this._isBuffering = false, t3;
    }
    dispose() {
      this._timeout !== void 0 && (this._coreBrowserService.window.clearTimeout(this._timeout), this._timeout = void 0);
    }
  };
  function Jo(s17, t3, e3, i3) {
    let r3 = e3.buffer.x, n2 = e3.buffer.y;
    if (!e3.buffer.hasScrollback) return Ga(r3, n2, s17, t3, e3, i3) + sn(n2, t3, e3, i3) + $a(r3, n2, s17, t3, e3, i3);
    let o5;
    if (n2 === t3) return o5 = r3 > s17 ? "D" : "C", Fi(Math.abs(r3 - s17), Ni(o5, i3));
    o5 = n2 > t3 ? "D" : "C";
    let l3 = Math.abs(n2 - t3), a7 = za(n2 > t3 ? s17 : r3, e3) + (l3 - 1) * e3.cols + 1 + Ka(n2 > t3 ? r3 : s17, e3);
    return Fi(a7, Ni(o5, i3));
  }
  function Ka(s17, t3) {
    return s17 - 1;
  }
  function za(s17, t3) {
    return t3.cols - s17;
  }
  function Ga(s17, t3, e3, i3, r3, n2) {
    return sn(t3, i3, r3, n2).length === 0 ? "" : Fi(el(s17, t3, s17, t3 - gt(t3, r3), false, r3).length, Ni("D", n2));
  }
  function sn(s17, t3, e3, i3) {
    let r3 = s17 - gt(s17, e3), n2 = t3 - gt(t3, e3), o5 = Math.abs(r3 - n2) - Va(s17, t3, e3);
    return Fi(o5, Ni(Qo(s17, t3), i3));
  }
  function $a(s17, t3, e3, i3, r3, n2) {
    let o5;
    sn(t3, i3, r3, n2).length > 0 ? o5 = i3 - gt(i3, r3) : o5 = t3;
    let l3 = i3, a7 = qa(s17, t3, e3, i3, r3, n2);
    return Fi(el(s17, o5, e3, l3, a7 === "C", r3).length, Ni(a7, n2));
  }
  function Va(s17, t3, e3) {
    let i3 = 0, r3 = s17 - gt(s17, e3), n2 = t3 - gt(t3, e3);
    for (let o5 = 0; o5 < Math.abs(r3 - n2); o5++) {
      let l3 = Qo(s17, t3) === "A" ? -1 : 1;
      e3.buffer.lines.get(r3 + l3 * o5)?.isWrapped && i3++;
    }
    return i3;
  }
  function gt(s17, t3) {
    let e3 = 0, i3 = t3.buffer.lines.get(s17), r3 = i3?.isWrapped;
    for (; r3 && s17 >= 0 && s17 < t3.rows; ) e3++, i3 = t3.buffer.lines.get(--s17), r3 = i3?.isWrapped;
    return e3;
  }
  function qa(s17, t3, e3, i3, r3, n2) {
    let o5;
    return sn(e3, i3, r3, n2).length > 0 ? o5 = i3 - gt(i3, r3) : o5 = t3, s17 < e3 && o5 <= i3 || s17 >= e3 && o5 < i3 ? "C" : "D";
  }
  function Qo(s17, t3) {
    return s17 > t3 ? "A" : "B";
  }
  function el(s17, t3, e3, i3, r3, n2) {
    let o5 = s17, l3 = t3, a7 = "";
    for (; (o5 !== e3 || l3 !== i3) && l3 >= 0 && l3 < n2.buffer.lines.length; ) o5 += r3 ? 1 : -1, r3 && o5 > n2.cols - 1 ? (a7 += n2.buffer.translateBufferLineToString(l3, false, s17, o5), o5 = 0, s17 = 0, l3++) : !r3 && o5 < 0 && (a7 += n2.buffer.translateBufferLineToString(l3, false, 0, s17 + 1), o5 = n2.cols - 1, s17 = o5, l3--);
    return a7 + n2.buffer.translateBufferLineToString(l3, false, s17, o5);
  }
  function Ni(s17, t3) {
    let e3 = t3 ? "O" : "[";
    return b.ESC + e3 + s17;
  }
  function Fi(s17, t3) {
    s17 = Math.floor(s17);
    let e3 = "";
    for (let i3 = 0; i3 < s17; i3++) e3 += t3;
    return e3;
  }
  var on2 = class {
    constructor(t3) {
      this._bufferService = t3;
      this.isSelectAllActive = false;
      this.selectionStartLength = 0;
    }
    clearSelection() {
      this.selectionStart = void 0, this.selectionEnd = void 0, this.isSelectAllActive = false, this.selectionStartLength = 0;
    }
    get finalSelectionStart() {
      return this.isSelectAllActive ? [0, 0] : !this.selectionEnd || !this.selectionStart ? this.selectionStart : this.areSelectionValuesReversed() ? this.selectionEnd : this.selectionStart;
    }
    get finalSelectionEnd() {
      if (this.isSelectAllActive) return [this._bufferService.cols, this._bufferService.buffer.ybase + this._bufferService.rows - 1];
      if (this.selectionStart) {
        if (!this.selectionEnd || this.areSelectionValuesReversed()) {
          let t3 = this.selectionStart[0] + this.selectionStartLength;
          return t3 > this._bufferService.cols ? t3 % this._bufferService.cols === 0 ? [this._bufferService.cols, this.selectionStart[1] + Math.floor(t3 / this._bufferService.cols) - 1] : [t3 % this._bufferService.cols, this.selectionStart[1] + Math.floor(t3 / this._bufferService.cols)] : [t3, this.selectionStart[1]];
        }
        if (this.selectionStartLength && this.selectionEnd[1] === this.selectionStart[1]) {
          let t3 = this.selectionStart[0] + this.selectionStartLength;
          return t3 > this._bufferService.cols ? [t3 % this._bufferService.cols, this.selectionStart[1] + Math.floor(t3 / this._bufferService.cols)] : [Math.max(t3, this.selectionEnd[0]), this.selectionEnd[1]];
        }
        return this.selectionEnd;
      }
    }
    areSelectionValuesReversed() {
      let t3 = this.selectionStart, e3 = this.selectionEnd;
      return !t3 || !e3 ? false : t3[1] > e3[1] || t3[1] === e3[1] && t3[0] > e3[0];
    }
    handleTrim(t3) {
      return this.selectionStart && (this.selectionStart[1] -= t3), this.selectionEnd && (this.selectionEnd[1] -= t3), this.selectionEnd && this.selectionEnd[1] < 0 ? (this.clearSelection(), true) : (this.selectionStart && this.selectionStart[1] < 0 && (this.selectionStart[1] = 0), false);
    }
  };
  function ws(s17, t3) {
    if (s17.start.y > s17.end.y) throw new Error(`Buffer range end (${s17.end.x}, ${s17.end.y}) cannot be before start (${s17.start.x}, ${s17.start.y})`);
    return t3 * (s17.end.y - s17.start.y) + (s17.end.x - s17.start.x + 1);
  }
  var Ds = 50;
  var Ya = 15;
  var ja = 50;
  var Xa = 500;
  var Za = "\xA0";
  var Ja = new RegExp(Za, "g");
  var ei = class extends D4 {
    constructor(e3, i3, r3, n2, o5, l3, a7, u3, h4) {
      super();
      this._element = e3;
      this._screenElement = i3;
      this._linkifier = r3;
      this._bufferService = n2;
      this._coreService = o5;
      this._mouseService = l3;
      this._optionsService = a7;
      this._renderService = u3;
      this._coreBrowserService = h4;
      this._dragScrollAmount = 0;
      this._enabled = true;
      this._workCell = new q2();
      this._mouseDownTimeStamp = 0;
      this._oldHasSelection = false;
      this._oldSelectionStart = void 0;
      this._oldSelectionEnd = void 0;
      this._onLinuxMouseSelection = this._register(new v3());
      this.onLinuxMouseSelection = this._onLinuxMouseSelection.event;
      this._onRedrawRequest = this._register(new v3());
      this.onRequestRedraw = this._onRedrawRequest.event;
      this._onSelectionChange = this._register(new v3());
      this.onSelectionChange = this._onSelectionChange.event;
      this._onRequestScrollLines = this._register(new v3());
      this.onRequestScrollLines = this._onRequestScrollLines.event;
      this._mouseMoveListener = (c3) => this._handleMouseMove(c3), this._mouseUpListener = (c3) => this._handleMouseUp(c3), this._coreService.onUserInput(() => {
        this.hasSelection && this.clearSelection();
      }), this._trimListener = this._bufferService.buffer.lines.onTrim((c3) => this._handleTrim(c3)), this._register(this._bufferService.buffers.onBufferActivate((c3) => this._handleBufferActivate(c3))), this.enable(), this._model = new on2(this._bufferService), this._activeSelectionMode = 0, this._register(C3(() => {
        this._removeMouseDownListeners();
      })), this._register(this._bufferService.onResize((c3) => {
        c3.rowsChanged && this.clearSelection();
      }));
    }
    reset() {
      this.clearSelection();
    }
    disable() {
      this.clearSelection(), this._enabled = false;
    }
    enable() {
      this._enabled = true;
    }
    get selectionStart() {
      return this._model.finalSelectionStart;
    }
    get selectionEnd() {
      return this._model.finalSelectionEnd;
    }
    get hasSelection() {
      let e3 = this._model.finalSelectionStart, i3 = this._model.finalSelectionEnd;
      return !e3 || !i3 ? false : e3[0] !== i3[0] || e3[1] !== i3[1];
    }
    get selectionText() {
      let e3 = this._model.finalSelectionStart, i3 = this._model.finalSelectionEnd;
      if (!e3 || !i3) return "";
      let r3 = this._bufferService.buffer, n2 = [];
      if (this._activeSelectionMode === 3) {
        if (e3[0] === i3[0]) return "";
        let l3 = e3[0] < i3[0] ? e3[0] : i3[0], a7 = e3[0] < i3[0] ? i3[0] : e3[0];
        for (let u3 = e3[1]; u3 <= i3[1]; u3++) {
          let h4 = r3.translateBufferLineToString(u3, true, l3, a7);
          n2.push(h4);
        }
      } else {
        let l3 = e3[1] === i3[1] ? i3[0] : void 0;
        n2.push(r3.translateBufferLineToString(e3[1], true, e3[0], l3));
        for (let a7 = e3[1] + 1; a7 <= i3[1] - 1; a7++) {
          let u3 = r3.lines.get(a7), h4 = r3.translateBufferLineToString(a7, true);
          u3?.isWrapped ? n2[n2.length - 1] += h4 : n2.push(h4);
        }
        if (e3[1] !== i3[1]) {
          let a7 = r3.lines.get(i3[1]), u3 = r3.translateBufferLineToString(i3[1], true, 0, i3[0]);
          a7 && a7.isWrapped ? n2[n2.length - 1] += u3 : n2.push(u3);
        }
      }
      return n2.map((l3) => l3.replace(Ja, " ")).join(Es ? `\r
` : `
`);
    }
    clearSelection() {
      this._model.clearSelection(), this._removeMouseDownListeners(), this.refresh(), this._onSelectionChange.fire();
    }
    refresh(e3) {
      this._refreshAnimationFrame || (this._refreshAnimationFrame = this._coreBrowserService.window.requestAnimationFrame(() => this._refresh())), Bi && e3 && this.selectionText.length && this._onLinuxMouseSelection.fire(this.selectionText);
    }
    _refresh() {
      this._refreshAnimationFrame = void 0, this._onRedrawRequest.fire({ start: this._model.finalSelectionStart, end: this._model.finalSelectionEnd, columnSelectMode: this._activeSelectionMode === 3 });
    }
    _isClickInSelection(e3) {
      let i3 = this._getMouseBufferCoords(e3), r3 = this._model.finalSelectionStart, n2 = this._model.finalSelectionEnd;
      return !r3 || !n2 || !i3 ? false : this._areCoordsInSelection(i3, r3, n2);
    }
    isCellInSelection(e3, i3) {
      let r3 = this._model.finalSelectionStart, n2 = this._model.finalSelectionEnd;
      return !r3 || !n2 ? false : this._areCoordsInSelection([e3, i3], r3, n2);
    }
    _areCoordsInSelection(e3, i3, r3) {
      return e3[1] > i3[1] && e3[1] < r3[1] || i3[1] === r3[1] && e3[1] === i3[1] && e3[0] >= i3[0] && e3[0] < r3[0] || i3[1] < r3[1] && e3[1] === r3[1] && e3[0] < r3[0] || i3[1] < r3[1] && e3[1] === i3[1] && e3[0] >= i3[0];
    }
    _selectWordAtCursor(e3, i3) {
      let r3 = this._linkifier.currentLink?.link?.range;
      if (r3) return this._model.selectionStart = [r3.start.x - 1, r3.start.y - 1], this._model.selectionStartLength = ws(r3, this._bufferService.cols), this._model.selectionEnd = void 0, true;
      let n2 = this._getMouseBufferCoords(e3);
      return n2 ? (this._selectWordAt(n2, i3), this._model.selectionEnd = void 0, true) : false;
    }
    selectAll() {
      this._model.isSelectAllActive = true, this.refresh(), this._onSelectionChange.fire();
    }
    selectLines(e3, i3) {
      this._model.clearSelection(), e3 = Math.max(e3, 0), i3 = Math.min(i3, this._bufferService.buffer.lines.length - 1), this._model.selectionStart = [0, e3], this._model.selectionEnd = [this._bufferService.cols, i3], this.refresh(), this._onSelectionChange.fire();
    }
    _handleTrim(e3) {
      this._model.handleTrim(e3) && this.refresh();
    }
    _getMouseBufferCoords(e3) {
      let i3 = this._mouseService.getCoords(e3, this._screenElement, this._bufferService.cols, this._bufferService.rows, true);
      if (i3) return i3[0]--, i3[1]--, i3[1] += this._bufferService.buffer.ydisp, i3;
    }
    _getMouseEventScrollAmount(e3) {
      let i3 = Ci(this._coreBrowserService.window, e3, this._screenElement)[1], r3 = this._renderService.dimensions.css.canvas.height;
      return i3 >= 0 && i3 <= r3 ? 0 : (i3 > r3 && (i3 -= r3), i3 = Math.min(Math.max(i3, -Ds), Ds), i3 /= Ds, i3 / Math.abs(i3) + Math.round(i3 * (Ya - 1)));
    }
    shouldForceSelection(e3) {
      return Zt2 ? e3.altKey && this._optionsService.rawOptions.macOptionClickForcesSelection : e3.shiftKey;
    }
    handleMouseDown(e3) {
      if (this._mouseDownTimeStamp = e3.timeStamp, !(e3.button === 2 && this.hasSelection) && e3.button === 0) {
        if (!this._enabled) {
          if (!this.shouldForceSelection(e3)) return;
          e3.stopPropagation();
        }
        e3.preventDefault(), this._dragScrollAmount = 0, this._enabled && e3.shiftKey ? this._handleIncrementalClick(e3) : e3.detail === 1 ? this._handleSingleClick(e3) : e3.detail === 2 ? this._handleDoubleClick(e3) : e3.detail === 3 && this._handleTripleClick(e3), this._addMouseDownListeners(), this.refresh(true);
      }
    }
    _addMouseDownListeners() {
      this._screenElement.ownerDocument && (this._screenElement.ownerDocument.addEventListener("mousemove", this._mouseMoveListener), this._screenElement.ownerDocument.addEventListener("mouseup", this._mouseUpListener)), this._dragScrollIntervalTimer = this._coreBrowserService.window.setInterval(() => this._dragScroll(), ja);
    }
    _removeMouseDownListeners() {
      this._screenElement.ownerDocument && (this._screenElement.ownerDocument.removeEventListener("mousemove", this._mouseMoveListener), this._screenElement.ownerDocument.removeEventListener("mouseup", this._mouseUpListener)), this._coreBrowserService.window.clearInterval(this._dragScrollIntervalTimer), this._dragScrollIntervalTimer = void 0;
    }
    _handleIncrementalClick(e3) {
      this._model.selectionStart && (this._model.selectionEnd = this._getMouseBufferCoords(e3));
    }
    _handleSingleClick(e3) {
      if (this._model.selectionStartLength = 0, this._model.isSelectAllActive = false, this._activeSelectionMode = this.shouldColumnSelect(e3) ? 3 : 0, this._model.selectionStart = this._getMouseBufferCoords(e3), !this._model.selectionStart) return;
      this._model.selectionEnd = void 0;
      let i3 = this._bufferService.buffer.lines.get(this._model.selectionStart[1]);
      i3 && i3.length !== this._model.selectionStart[0] && i3.hasWidth(this._model.selectionStart[0]) === 0 && this._model.selectionStart[0]++;
    }
    _handleDoubleClick(e3) {
      this._selectWordAtCursor(e3, true) && (this._activeSelectionMode = 1);
    }
    _handleTripleClick(e3) {
      let i3 = this._getMouseBufferCoords(e3);
      i3 && (this._activeSelectionMode = 2, this._selectLineAt(i3[1]));
    }
    shouldColumnSelect(e3) {
      return e3.altKey && !(Zt2 && this._optionsService.rawOptions.macOptionClickForcesSelection);
    }
    _handleMouseMove(e3) {
      if (e3.stopImmediatePropagation(), !this._model.selectionStart) return;
      let i3 = this._model.selectionEnd ? [this._model.selectionEnd[0], this._model.selectionEnd[1]] : null;
      if (this._model.selectionEnd = this._getMouseBufferCoords(e3), !this._model.selectionEnd) {
        this.refresh(true);
        return;
      }
      this._activeSelectionMode === 2 ? this._model.selectionEnd[1] < this._model.selectionStart[1] ? this._model.selectionEnd[0] = 0 : this._model.selectionEnd[0] = this._bufferService.cols : this._activeSelectionMode === 1 && this._selectToWordAt(this._model.selectionEnd), this._dragScrollAmount = this._getMouseEventScrollAmount(e3), this._activeSelectionMode !== 3 && (this._dragScrollAmount > 0 ? this._model.selectionEnd[0] = this._bufferService.cols : this._dragScrollAmount < 0 && (this._model.selectionEnd[0] = 0));
      let r3 = this._bufferService.buffer;
      if (this._model.selectionEnd[1] < r3.lines.length) {
        let n2 = r3.lines.get(this._model.selectionEnd[1]);
        n2 && n2.hasWidth(this._model.selectionEnd[0]) === 0 && this._model.selectionEnd[0] < this._bufferService.cols && this._model.selectionEnd[0]++;
      }
      (!i3 || i3[0] !== this._model.selectionEnd[0] || i3[1] !== this._model.selectionEnd[1]) && this.refresh(true);
    }
    _dragScroll() {
      if (!(!this._model.selectionEnd || !this._model.selectionStart) && this._dragScrollAmount) {
        this._onRequestScrollLines.fire({ amount: this._dragScrollAmount, suppressScrollEvent: false });
        let e3 = this._bufferService.buffer;
        this._dragScrollAmount > 0 ? (this._activeSelectionMode !== 3 && (this._model.selectionEnd[0] = this._bufferService.cols), this._model.selectionEnd[1] = Math.min(e3.ydisp + this._bufferService.rows, e3.lines.length - 1)) : (this._activeSelectionMode !== 3 && (this._model.selectionEnd[0] = 0), this._model.selectionEnd[1] = e3.ydisp), this.refresh();
      }
    }
    _handleMouseUp(e3) {
      let i3 = e3.timeStamp - this._mouseDownTimeStamp;
      if (this._removeMouseDownListeners(), this.selectionText.length <= 1 && i3 < Xa && e3.altKey && this._optionsService.rawOptions.altClickMovesCursor) {
        if (this._bufferService.buffer.ybase === this._bufferService.buffer.ydisp) {
          let r3 = this._mouseService.getCoords(e3, this._element, this._bufferService.cols, this._bufferService.rows, false);
          if (r3 && r3[0] !== void 0 && r3[1] !== void 0) {
            let n2 = Jo(r3[0] - 1, r3[1] - 1, this._bufferService, this._coreService.decPrivateModes.applicationCursorKeys);
            this._coreService.triggerDataEvent(n2, true);
          }
        }
      } else this._fireEventIfSelectionChanged();
    }
    _fireEventIfSelectionChanged() {
      let e3 = this._model.finalSelectionStart, i3 = this._model.finalSelectionEnd, r3 = !!e3 && !!i3 && (e3[0] !== i3[0] || e3[1] !== i3[1]);
      if (!r3) {
        this._oldHasSelection && this._fireOnSelectionChange(e3, i3, r3);
        return;
      }
      !e3 || !i3 || (!this._oldSelectionStart || !this._oldSelectionEnd || e3[0] !== this._oldSelectionStart[0] || e3[1] !== this._oldSelectionStart[1] || i3[0] !== this._oldSelectionEnd[0] || i3[1] !== this._oldSelectionEnd[1]) && this._fireOnSelectionChange(e3, i3, r3);
    }
    _fireOnSelectionChange(e3, i3, r3) {
      this._oldSelectionStart = e3, this._oldSelectionEnd = i3, this._oldHasSelection = r3, this._onSelectionChange.fire();
    }
    _handleBufferActivate(e3) {
      this.clearSelection(), this._trimListener.dispose(), this._trimListener = e3.activeBuffer.lines.onTrim((i3) => this._handleTrim(i3));
    }
    _convertViewportColToCharacterIndex(e3, i3) {
      let r3 = i3;
      for (let n2 = 0; i3 >= n2; n2++) {
        let o5 = e3.loadCell(n2, this._workCell).getChars().length;
        this._workCell.getWidth() === 0 ? r3-- : o5 > 1 && i3 !== n2 && (r3 += o5 - 1);
      }
      return r3;
    }
    setSelection(e3, i3, r3) {
      this._model.clearSelection(), this._removeMouseDownListeners(), this._model.selectionStart = [e3, i3], this._model.selectionStartLength = r3, this.refresh(), this._fireEventIfSelectionChanged();
    }
    rightClickSelect(e3) {
      this._isClickInSelection(e3) || (this._selectWordAtCursor(e3, false) && this.refresh(true), this._fireEventIfSelectionChanged());
    }
    _getWordAt(e3, i3, r3 = true, n2 = true) {
      if (e3[0] >= this._bufferService.cols) return;
      let o5 = this._bufferService.buffer, l3 = o5.lines.get(e3[1]);
      if (!l3) return;
      let a7 = o5.translateBufferLineToString(e3[1], false), u3 = this._convertViewportColToCharacterIndex(l3, e3[0]), h4 = u3, c3 = e3[0] - u3, d2 = 0, _5 = 0, p3 = 0, m3 = 0;
      if (a7.charAt(u3) === " ") {
        for (; u3 > 0 && a7.charAt(u3 - 1) === " "; ) u3--;
        for (; h4 < a7.length && a7.charAt(h4 + 1) === " "; ) h4++;
      } else {
        let R = e3[0], O4 = e3[0];
        l3.getWidth(R) === 0 && (d2++, R--), l3.getWidth(O4) === 2 && (_5++, O4++);
        let I2 = l3.getString(O4).length;
        for (I2 > 1 && (m3 += I2 - 1, h4 += I2 - 1); R > 0 && u3 > 0 && !this._isCharWordSeparator(l3.loadCell(R - 1, this._workCell)); ) {
          l3.loadCell(R - 1, this._workCell);
          let k2 = this._workCell.getChars().length;
          this._workCell.getWidth() === 0 ? (d2++, R--) : k2 > 1 && (p3 += k2 - 1, u3 -= k2 - 1), u3--, R--;
        }
        for (; O4 < l3.length && h4 + 1 < a7.length && !this._isCharWordSeparator(l3.loadCell(O4 + 1, this._workCell)); ) {
          l3.loadCell(O4 + 1, this._workCell);
          let k2 = this._workCell.getChars().length;
          this._workCell.getWidth() === 2 ? (_5++, O4++) : k2 > 1 && (m3 += k2 - 1, h4 += k2 - 1), h4++, O4++;
        }
      }
      h4++;
      let f4 = u3 + c3 - d2 + p3, A3 = Math.min(this._bufferService.cols, h4 - u3 + d2 + _5 - p3 - m3);
      if (!(!i3 && a7.slice(u3, h4).trim() === "")) {
        if (r3 && f4 === 0 && l3.getCodePoint(0) !== 32) {
          let R = o5.lines.get(e3[1] - 1);
          if (R && l3.isWrapped && R.getCodePoint(this._bufferService.cols - 1) !== 32) {
            let O4 = this._getWordAt([this._bufferService.cols - 1, e3[1] - 1], false, true, false);
            if (O4) {
              let I2 = this._bufferService.cols - O4.start;
              f4 -= I2, A3 += I2;
            }
          }
        }
        if (n2 && f4 + A3 === this._bufferService.cols && l3.getCodePoint(this._bufferService.cols - 1) !== 32) {
          let R = o5.lines.get(e3[1] + 1);
          if (R?.isWrapped && R.getCodePoint(0) !== 32) {
            let O4 = this._getWordAt([0, e3[1] + 1], false, false, true);
            O4 && (A3 += O4.length);
          }
        }
        return { start: f4, length: A3 };
      }
    }
    _selectWordAt(e3, i3) {
      let r3 = this._getWordAt(e3, i3);
      if (r3) {
        for (; r3.start < 0; ) r3.start += this._bufferService.cols, e3[1]--;
        this._model.selectionStart = [r3.start, e3[1]], this._model.selectionStartLength = r3.length;
      }
    }
    _selectToWordAt(e3) {
      let i3 = this._getWordAt(e3, true);
      if (i3) {
        let r3 = e3[1];
        for (; i3.start < 0; ) i3.start += this._bufferService.cols, r3--;
        if (!this._model.areSelectionValuesReversed()) for (; i3.start + i3.length > this._bufferService.cols; ) i3.length -= this._bufferService.cols, r3++;
        this._model.selectionEnd = [this._model.areSelectionValuesReversed() ? i3.start : i3.start + i3.length, r3];
      }
    }
    _isCharWordSeparator(e3) {
      return e3.getWidth() === 0 ? false : this._optionsService.rawOptions.wordSeparator.indexOf(e3.getChars()) >= 0;
    }
    _selectLineAt(e3) {
      let i3 = this._bufferService.buffer.getWrappedRangeForLine(e3), r3 = { start: { x: 0, y: i3.first }, end: { x: this._bufferService.cols - 1, y: i3.last } };
      this._model.selectionStart = [0, i3.first], this._model.selectionEnd = void 0, this._model.selectionStartLength = ws(r3, this._bufferService.cols);
    }
  };
  ei = M([S2(3, F2), S2(4, ge2), S2(5, Dt2), S2(6, H3), S2(7, ce2), S2(8, ae)], ei);
  var Hi = class {
    constructor() {
      this._data = {};
    }
    set(t3, e3, i3) {
      this._data[t3] || (this._data[t3] = {}), this._data[t3][e3] = i3;
    }
    get(t3, e3) {
      return this._data[t3] ? this._data[t3][e3] : void 0;
    }
    clear() {
      this._data = {};
    }
  };
  var Wi = class {
    constructor() {
      this._color = new Hi();
      this._css = new Hi();
    }
    setCss(t3, e3, i3) {
      this._css.set(t3, e3, i3);
    }
    getCss(t3, e3) {
      return this._css.get(t3, e3);
    }
    setColor(t3, e3, i3) {
      this._color.set(t3, e3, i3);
    }
    getColor(t3, e3) {
      return this._color.get(t3, e3);
    }
    clear() {
      this._color.clear(), this._css.clear();
    }
  };
  var re = Object.freeze((() => {
    let s17 = [z3.toColor("#2e3436"), z3.toColor("#cc0000"), z3.toColor("#4e9a06"), z3.toColor("#c4a000"), z3.toColor("#3465a4"), z3.toColor("#75507b"), z3.toColor("#06989a"), z3.toColor("#d3d7cf"), z3.toColor("#555753"), z3.toColor("#ef2929"), z3.toColor("#8ae234"), z3.toColor("#fce94f"), z3.toColor("#729fcf"), z3.toColor("#ad7fa8"), z3.toColor("#34e2e2"), z3.toColor("#eeeeec")], t3 = [0, 95, 135, 175, 215, 255];
    for (let e3 = 0; e3 < 216; e3++) {
      let i3 = t3[e3 / 36 % 6 | 0], r3 = t3[e3 / 6 % 6 | 0], n2 = t3[e3 % 6];
      s17.push({ css: j3.toCss(i3, r3, n2), rgba: j3.toRgba(i3, r3, n2) });
    }
    for (let e3 = 0; e3 < 24; e3++) {
      let i3 = 8 + e3 * 10;
      s17.push({ css: j3.toCss(i3, i3, i3), rgba: j3.toRgba(i3, i3, i3) });
    }
    return s17;
  })());
  var St2 = z3.toColor("#ffffff");
  var Ki = z3.toColor("#000000");
  var tl = z3.toColor("#ffffff");
  var il = Ki;
  var Ui = { css: "rgba(255, 255, 255, 0.3)", rgba: 4294967117 };
  var Qa = St2;
  var ti = class extends D4 {
    constructor(e3) {
      super();
      this._optionsService = e3;
      this._contrastCache = new Wi();
      this._halfContrastCache = new Wi();
      this._onChangeColors = this._register(new v3());
      this.onChangeColors = this._onChangeColors.event;
      this._colors = { foreground: St2, background: Ki, cursor: tl, cursorAccent: il, selectionForeground: void 0, selectionBackgroundTransparent: Ui, selectionBackgroundOpaque: U.blend(Ki, Ui), selectionInactiveBackgroundTransparent: Ui, selectionInactiveBackgroundOpaque: U.blend(Ki, Ui), scrollbarSliderBackground: U.opacity(St2, 0.2), scrollbarSliderHoverBackground: U.opacity(St2, 0.4), scrollbarSliderActiveBackground: U.opacity(St2, 0.5), overviewRulerBorder: St2, ansi: re.slice(), contrastCache: this._contrastCache, halfContrastCache: this._halfContrastCache }, this._updateRestoreColors(), this._setTheme(this._optionsService.rawOptions.theme), this._register(this._optionsService.onSpecificOptionChange("minimumContrastRatio", () => this._contrastCache.clear())), this._register(this._optionsService.onSpecificOptionChange("theme", () => this._setTheme(this._optionsService.rawOptions.theme)));
    }
    get colors() {
      return this._colors;
    }
    _setTheme(e3 = {}) {
      let i3 = this._colors;
      if (i3.foreground = K2(e3.foreground, St2), i3.background = K2(e3.background, Ki), i3.cursor = U.blend(i3.background, K2(e3.cursor, tl)), i3.cursorAccent = U.blend(i3.background, K2(e3.cursorAccent, il)), i3.selectionBackgroundTransparent = K2(e3.selectionBackground, Ui), i3.selectionBackgroundOpaque = U.blend(i3.background, i3.selectionBackgroundTransparent), i3.selectionInactiveBackgroundTransparent = K2(e3.selectionInactiveBackground, i3.selectionBackgroundTransparent), i3.selectionInactiveBackgroundOpaque = U.blend(i3.background, i3.selectionInactiveBackgroundTransparent), i3.selectionForeground = e3.selectionForeground ? K2(e3.selectionForeground, ps2) : void 0, i3.selectionForeground === ps2 && (i3.selectionForeground = void 0), U.isOpaque(i3.selectionBackgroundTransparent) && (i3.selectionBackgroundTransparent = U.opacity(i3.selectionBackgroundTransparent, 0.3)), U.isOpaque(i3.selectionInactiveBackgroundTransparent) && (i3.selectionInactiveBackgroundTransparent = U.opacity(i3.selectionInactiveBackgroundTransparent, 0.3)), i3.scrollbarSliderBackground = K2(e3.scrollbarSliderBackground, U.opacity(i3.foreground, 0.2)), i3.scrollbarSliderHoverBackground = K2(e3.scrollbarSliderHoverBackground, U.opacity(i3.foreground, 0.4)), i3.scrollbarSliderActiveBackground = K2(e3.scrollbarSliderActiveBackground, U.opacity(i3.foreground, 0.5)), i3.overviewRulerBorder = K2(e3.overviewRulerBorder, Qa), i3.ansi = re.slice(), i3.ansi[0] = K2(e3.black, re[0]), i3.ansi[1] = K2(e3.red, re[1]), i3.ansi[2] = K2(e3.green, re[2]), i3.ansi[3] = K2(e3.yellow, re[3]), i3.ansi[4] = K2(e3.blue, re[4]), i3.ansi[5] = K2(e3.magenta, re[5]), i3.ansi[6] = K2(e3.cyan, re[6]), i3.ansi[7] = K2(e3.white, re[7]), i3.ansi[8] = K2(e3.brightBlack, re[8]), i3.ansi[9] = K2(e3.brightRed, re[9]), i3.ansi[10] = K2(e3.brightGreen, re[10]), i3.ansi[11] = K2(e3.brightYellow, re[11]), i3.ansi[12] = K2(e3.brightBlue, re[12]), i3.ansi[13] = K2(e3.brightMagenta, re[13]), i3.ansi[14] = K2(e3.brightCyan, re[14]), i3.ansi[15] = K2(e3.brightWhite, re[15]), e3.extendedAnsi) {
        let r3 = Math.min(i3.ansi.length - 16, e3.extendedAnsi.length);
        for (let n2 = 0; n2 < r3; n2++) i3.ansi[n2 + 16] = K2(e3.extendedAnsi[n2], re[n2 + 16]);
      }
      this._contrastCache.clear(), this._halfContrastCache.clear(), this._updateRestoreColors(), this._onChangeColors.fire(this.colors);
    }
    restoreColor(e3) {
      this._restoreColor(e3), this._onChangeColors.fire(this.colors);
    }
    _restoreColor(e3) {
      if (e3 === void 0) {
        for (let i3 = 0; i3 < this._restoreColors.ansi.length; ++i3) this._colors.ansi[i3] = this._restoreColors.ansi[i3];
        return;
      }
      switch (e3) {
        case 256:
          this._colors.foreground = this._restoreColors.foreground;
          break;
        case 257:
          this._colors.background = this._restoreColors.background;
          break;
        case 258:
          this._colors.cursor = this._restoreColors.cursor;
          break;
        default:
          this._colors.ansi[e3] = this._restoreColors.ansi[e3];
      }
    }
    modifyColors(e3) {
      e3(this._colors), this._onChangeColors.fire(this.colors);
    }
    _updateRestoreColors() {
      this._restoreColors = { foreground: this._colors.foreground, background: this._colors.background, cursor: this._colors.cursor, ansi: this._colors.ansi.slice() };
    }
  };
  ti = M([S2(0, H3)], ti);
  function K2(s17, t3) {
    if (s17 !== void 0) try {
      return z3.toColor(s17);
    } catch {
    }
    return t3;
  }
  var Rs = class {
    constructor(...t3) {
      this._entries = /* @__PURE__ */ new Map();
      for (let [e3, i3] of t3) this.set(e3, i3);
    }
    set(t3, e3) {
      let i3 = this._entries.get(t3);
      return this._entries.set(t3, e3), i3;
    }
    forEach(t3) {
      for (let [e3, i3] of this._entries.entries()) t3(e3, i3);
    }
    has(t3) {
      return this._entries.has(t3);
    }
    get(t3) {
      return this._entries.get(t3);
    }
  };
  var ln2 = class {
    constructor() {
      this._services = new Rs();
      this._services.set(xt2, this);
    }
    setService(t3, e3) {
      this._services.set(t3, e3);
    }
    getService(t3) {
      return this._services.get(t3);
    }
    createInstance(t3, ...e3) {
      let i3 = Xs(t3).sort((o5, l3) => o5.index - l3.index), r3 = [];
      for (let o5 of i3) {
        let l3 = this._services.get(o5.id);
        if (!l3) throw new Error(`[createInstance] ${t3.name} depends on UNKNOWN service ${o5.id._id}.`);
        r3.push(l3);
      }
      let n2 = i3.length > 0 ? i3[0].index : e3.length;
      if (e3.length !== n2) throw new Error(`[createInstance] First service dependency of ${t3.name} at position ${n2 + 1} conflicts with ${e3.length} static arguments`);
      return new t3(...e3, ...r3);
    }
  };
  var ec = { trace: 0, debug: 1, info: 2, warn: 3, error: 4, off: 5 };
  var tc = "xterm.js: ";
  var ii = class extends D4 {
    constructor(e3) {
      super();
      this._optionsService = e3;
      this._logLevel = 5;
      this._updateLogLevel(), this._register(this._optionsService.onSpecificOptionChange("logLevel", () => this._updateLogLevel())), ic = this;
    }
    get logLevel() {
      return this._logLevel;
    }
    _updateLogLevel() {
      this._logLevel = ec[this._optionsService.rawOptions.logLevel];
    }
    _evalLazyOptionalParams(e3) {
      for (let i3 = 0; i3 < e3.length; i3++) typeof e3[i3] == "function" && (e3[i3] = e3[i3]());
    }
    _log(e3, i3, r3) {
      this._evalLazyOptionalParams(r3), e3.call(console, (this._optionsService.options.logger ? "" : tc) + i3, ...r3);
    }
    trace(e3, ...i3) {
      this._logLevel <= 0 && this._log(this._optionsService.options.logger?.trace.bind(this._optionsService.options.logger) ?? console.log, e3, i3);
    }
    debug(e3, ...i3) {
      this._logLevel <= 1 && this._log(this._optionsService.options.logger?.debug.bind(this._optionsService.options.logger) ?? console.log, e3, i3);
    }
    info(e3, ...i3) {
      this._logLevel <= 2 && this._log(this._optionsService.options.logger?.info.bind(this._optionsService.options.logger) ?? console.info, e3, i3);
    }
    warn(e3, ...i3) {
      this._logLevel <= 3 && this._log(this._optionsService.options.logger?.warn.bind(this._optionsService.options.logger) ?? console.warn, e3, i3);
    }
    error(e3, ...i3) {
      this._logLevel <= 4 && this._log(this._optionsService.options.logger?.error.bind(this._optionsService.options.logger) ?? console.error, e3, i3);
    }
  };
  ii = M([S2(0, H3)], ii);
  var ic;
  var zi = class extends D4 {
    constructor(e3) {
      super();
      this._maxLength = e3;
      this.onDeleteEmitter = this._register(new v3());
      this.onDelete = this.onDeleteEmitter.event;
      this.onInsertEmitter = this._register(new v3());
      this.onInsert = this.onInsertEmitter.event;
      this.onTrimEmitter = this._register(new v3());
      this.onTrim = this.onTrimEmitter.event;
      this._array = new Array(this._maxLength), this._startIndex = 0, this._length = 0;
    }
    get maxLength() {
      return this._maxLength;
    }
    set maxLength(e3) {
      if (this._maxLength === e3) return;
      let i3 = new Array(e3);
      for (let r3 = 0; r3 < Math.min(e3, this.length); r3++) i3[r3] = this._array[this._getCyclicIndex(r3)];
      this._array = i3, this._maxLength = e3, this._startIndex = 0;
    }
    get length() {
      return this._length;
    }
    set length(e3) {
      if (e3 > this._length) for (let i3 = this._length; i3 < e3; i3++) this._array[i3] = void 0;
      this._length = e3;
    }
    get(e3) {
      return this._array[this._getCyclicIndex(e3)];
    }
    set(e3, i3) {
      this._array[this._getCyclicIndex(e3)] = i3;
    }
    push(e3) {
      this._array[this._getCyclicIndex(this._length)] = e3, this._length === this._maxLength ? (this._startIndex = ++this._startIndex % this._maxLength, this.onTrimEmitter.fire(1)) : this._length++;
    }
    recycle() {
      if (this._length !== this._maxLength) throw new Error("Can only recycle when the buffer is full");
      return this._startIndex = ++this._startIndex % this._maxLength, this.onTrimEmitter.fire(1), this._array[this._getCyclicIndex(this._length - 1)];
    }
    get isFull() {
      return this._length === this._maxLength;
    }
    pop() {
      return this._array[this._getCyclicIndex(this._length-- - 1)];
    }
    splice(e3, i3, ...r3) {
      if (i3) {
        for (let n2 = e3; n2 < this._length - i3; n2++) this._array[this._getCyclicIndex(n2)] = this._array[this._getCyclicIndex(n2 + i3)];
        this._length -= i3, this.onDeleteEmitter.fire({ index: e3, amount: i3 });
      }
      for (let n2 = this._length - 1; n2 >= e3; n2--) this._array[this._getCyclicIndex(n2 + r3.length)] = this._array[this._getCyclicIndex(n2)];
      for (let n2 = 0; n2 < r3.length; n2++) this._array[this._getCyclicIndex(e3 + n2)] = r3[n2];
      if (r3.length && this.onInsertEmitter.fire({ index: e3, amount: r3.length }), this._length + r3.length > this._maxLength) {
        let n2 = this._length + r3.length - this._maxLength;
        this._startIndex += n2, this._length = this._maxLength, this.onTrimEmitter.fire(n2);
      } else this._length += r3.length;
    }
    trimStart(e3) {
      e3 > this._length && (e3 = this._length), this._startIndex += e3, this._length -= e3, this.onTrimEmitter.fire(e3);
    }
    shiftElements(e3, i3, r3) {
      if (!(i3 <= 0)) {
        if (e3 < 0 || e3 >= this._length) throw new Error("start argument out of range");
        if (e3 + r3 < 0) throw new Error("Cannot shift elements in list beyond index 0");
        if (r3 > 0) {
          for (let o5 = i3 - 1; o5 >= 0; o5--) this.set(e3 + o5 + r3, this.get(e3 + o5));
          let n2 = e3 + i3 + r3 - this._length;
          if (n2 > 0) for (this._length += n2; this._length > this._maxLength; ) this._length--, this._startIndex++, this.onTrimEmitter.fire(1);
        } else for (let n2 = 0; n2 < i3; n2++) this.set(e3 + n2 + r3, this.get(e3 + n2));
      }
    }
    _getCyclicIndex(e3) {
      return (this._startIndex + e3) % this._maxLength;
    }
  };
  var B3 = 3;
  var X = Object.freeze(new De2());
  var an2 = 0;
  var Ls = 2;
  var Ze = class s14 {
    constructor(t3, e3, i3 = false) {
      this.isWrapped = i3;
      this._combined = {};
      this._extendedAttrs = {};
      this._data = new Uint32Array(t3 * B3);
      let r3 = e3 || q2.fromCharData([0, ir2, 1, 0]);
      for (let n2 = 0; n2 < t3; ++n2) this.setCell(n2, r3);
      this.length = t3;
    }
    get(t3) {
      let e3 = this._data[t3 * B3 + 0], i3 = e3 & 2097151;
      return [this._data[t3 * B3 + 1], e3 & 2097152 ? this._combined[t3] : i3 ? Ce(i3) : "", e3 >> 22, e3 & 2097152 ? this._combined[t3].charCodeAt(this._combined[t3].length - 1) : i3];
    }
    set(t3, e3) {
      this._data[t3 * B3 + 1] = e3[0], e3[1].length > 1 ? (this._combined[t3] = e3[1], this._data[t3 * B3 + 0] = t3 | 2097152 | e3[2] << 22) : this._data[t3 * B3 + 0] = e3[1].charCodeAt(0) | e3[2] << 22;
    }
    getWidth(t3) {
      return this._data[t3 * B3 + 0] >> 22;
    }
    hasWidth(t3) {
      return this._data[t3 * B3 + 0] & 12582912;
    }
    getFg(t3) {
      return this._data[t3 * B3 + 1];
    }
    getBg(t3) {
      return this._data[t3 * B3 + 2];
    }
    hasContent(t3) {
      return this._data[t3 * B3 + 0] & 4194303;
    }
    getCodePoint(t3) {
      let e3 = this._data[t3 * B3 + 0];
      return e3 & 2097152 ? this._combined[t3].charCodeAt(this._combined[t3].length - 1) : e3 & 2097151;
    }
    isCombined(t3) {
      return this._data[t3 * B3 + 0] & 2097152;
    }
    getString(t3) {
      let e3 = this._data[t3 * B3 + 0];
      return e3 & 2097152 ? this._combined[t3] : e3 & 2097151 ? Ce(e3 & 2097151) : "";
    }
    isProtected(t3) {
      return this._data[t3 * B3 + 2] & 536870912;
    }
    loadCell(t3, e3) {
      return an2 = t3 * B3, e3.content = this._data[an2 + 0], e3.fg = this._data[an2 + 1], e3.bg = this._data[an2 + 2], e3.content & 2097152 && (e3.combinedData = this._combined[t3]), e3.bg & 268435456 && (e3.extended = this._extendedAttrs[t3]), e3;
    }
    setCell(t3, e3) {
      e3.content & 2097152 && (this._combined[t3] = e3.combinedData), e3.bg & 268435456 && (this._extendedAttrs[t3] = e3.extended), this._data[t3 * B3 + 0] = e3.content, this._data[t3 * B3 + 1] = e3.fg, this._data[t3 * B3 + 2] = e3.bg;
    }
    setCellFromCodepoint(t3, e3, i3, r3) {
      r3.bg & 268435456 && (this._extendedAttrs[t3] = r3.extended), this._data[t3 * B3 + 0] = e3 | i3 << 22, this._data[t3 * B3 + 1] = r3.fg, this._data[t3 * B3 + 2] = r3.bg;
    }
    addCodepointToCell(t3, e3, i3) {
      let r3 = this._data[t3 * B3 + 0];
      r3 & 2097152 ? this._combined[t3] += Ce(e3) : r3 & 2097151 ? (this._combined[t3] = Ce(r3 & 2097151) + Ce(e3), r3 &= -2097152, r3 |= 2097152) : r3 = e3 | 1 << 22, i3 && (r3 &= -12582913, r3 |= i3 << 22), this._data[t3 * B3 + 0] = r3;
    }
    insertCells(t3, e3, i3) {
      if (t3 %= this.length, t3 && this.getWidth(t3 - 1) === 2 && this.setCellFromCodepoint(t3 - 1, 0, 1, i3), e3 < this.length - t3) {
        let r3 = new q2();
        for (let n2 = this.length - t3 - e3 - 1; n2 >= 0; --n2) this.setCell(t3 + e3 + n2, this.loadCell(t3 + n2, r3));
        for (let n2 = 0; n2 < e3; ++n2) this.setCell(t3 + n2, i3);
      } else for (let r3 = t3; r3 < this.length; ++r3) this.setCell(r3, i3);
      this.getWidth(this.length - 1) === 2 && this.setCellFromCodepoint(this.length - 1, 0, 1, i3);
    }
    deleteCells(t3, e3, i3) {
      if (t3 %= this.length, e3 < this.length - t3) {
        let r3 = new q2();
        for (let n2 = 0; n2 < this.length - t3 - e3; ++n2) this.setCell(t3 + n2, this.loadCell(t3 + e3 + n2, r3));
        for (let n2 = this.length - e3; n2 < this.length; ++n2) this.setCell(n2, i3);
      } else for (let r3 = t3; r3 < this.length; ++r3) this.setCell(r3, i3);
      t3 && this.getWidth(t3 - 1) === 2 && this.setCellFromCodepoint(t3 - 1, 0, 1, i3), this.getWidth(t3) === 0 && !this.hasContent(t3) && this.setCellFromCodepoint(t3, 0, 1, i3);
    }
    replaceCells(t3, e3, i3, r3 = false) {
      if (r3) {
        for (t3 && this.getWidth(t3 - 1) === 2 && !this.isProtected(t3 - 1) && this.setCellFromCodepoint(t3 - 1, 0, 1, i3), e3 < this.length && this.getWidth(e3 - 1) === 2 && !this.isProtected(e3) && this.setCellFromCodepoint(e3, 0, 1, i3); t3 < e3 && t3 < this.length; ) this.isProtected(t3) || this.setCell(t3, i3), t3++;
        return;
      }
      for (t3 && this.getWidth(t3 - 1) === 2 && this.setCellFromCodepoint(t3 - 1, 0, 1, i3), e3 < this.length && this.getWidth(e3 - 1) === 2 && this.setCellFromCodepoint(e3, 0, 1, i3); t3 < e3 && t3 < this.length; ) this.setCell(t3++, i3);
    }
    resize(t3, e3) {
      if (t3 === this.length) return this._data.length * 4 * Ls < this._data.buffer.byteLength;
      let i3 = t3 * B3;
      if (t3 > this.length) {
        if (this._data.buffer.byteLength >= i3 * 4) this._data = new Uint32Array(this._data.buffer, 0, i3);
        else {
          let r3 = new Uint32Array(i3);
          r3.set(this._data), this._data = r3;
        }
        for (let r3 = this.length; r3 < t3; ++r3) this.setCell(r3, e3);
      } else {
        this._data = this._data.subarray(0, i3);
        let r3 = Object.keys(this._combined);
        for (let o5 = 0; o5 < r3.length; o5++) {
          let l3 = parseInt(r3[o5], 10);
          l3 >= t3 && delete this._combined[l3];
        }
        let n2 = Object.keys(this._extendedAttrs);
        for (let o5 = 0; o5 < n2.length; o5++) {
          let l3 = parseInt(n2[o5], 10);
          l3 >= t3 && delete this._extendedAttrs[l3];
        }
      }
      return this.length = t3, i3 * 4 * Ls < this._data.buffer.byteLength;
    }
    cleanupMemory() {
      if (this._data.length * 4 * Ls < this._data.buffer.byteLength) {
        let t3 = new Uint32Array(this._data.length);
        return t3.set(this._data), this._data = t3, 1;
      }
      return 0;
    }
    fill(t3, e3 = false) {
      if (e3) {
        for (let i3 = 0; i3 < this.length; ++i3) this.isProtected(i3) || this.setCell(i3, t3);
        return;
      }
      this._combined = {}, this._extendedAttrs = {};
      for (let i3 = 0; i3 < this.length; ++i3) this.setCell(i3, t3);
    }
    copyFrom(t3) {
      this.length !== t3.length ? this._data = new Uint32Array(t3._data) : this._data.set(t3._data), this.length = t3.length, this._combined = {};
      for (let e3 in t3._combined) this._combined[e3] = t3._combined[e3];
      this._extendedAttrs = {};
      for (let e3 in t3._extendedAttrs) this._extendedAttrs[e3] = t3._extendedAttrs[e3];
      this.isWrapped = t3.isWrapped;
    }
    clone() {
      let t3 = new s14(0);
      t3._data = new Uint32Array(this._data), t3.length = this.length;
      for (let e3 in this._combined) t3._combined[e3] = this._combined[e3];
      for (let e3 in this._extendedAttrs) t3._extendedAttrs[e3] = this._extendedAttrs[e3];
      return t3.isWrapped = this.isWrapped, t3;
    }
    getTrimmedLength() {
      for (let t3 = this.length - 1; t3 >= 0; --t3) if (this._data[t3 * B3 + 0] & 4194303) return t3 + (this._data[t3 * B3 + 0] >> 22);
      return 0;
    }
    getNoBgTrimmedLength() {
      for (let t3 = this.length - 1; t3 >= 0; --t3) if (this._data[t3 * B3 + 0] & 4194303 || this._data[t3 * B3 + 2] & 50331648) return t3 + (this._data[t3 * B3 + 0] >> 22);
      return 0;
    }
    copyCellsFrom(t3, e3, i3, r3, n2) {
      let o5 = t3._data;
      if (n2) for (let a7 = r3 - 1; a7 >= 0; a7--) {
        for (let u3 = 0; u3 < B3; u3++) this._data[(i3 + a7) * B3 + u3] = o5[(e3 + a7) * B3 + u3];
        o5[(e3 + a7) * B3 + 2] & 268435456 && (this._extendedAttrs[i3 + a7] = t3._extendedAttrs[e3 + a7]);
      }
      else for (let a7 = 0; a7 < r3; a7++) {
        for (let u3 = 0; u3 < B3; u3++) this._data[(i3 + a7) * B3 + u3] = o5[(e3 + a7) * B3 + u3];
        o5[(e3 + a7) * B3 + 2] & 268435456 && (this._extendedAttrs[i3 + a7] = t3._extendedAttrs[e3 + a7]);
      }
      let l3 = Object.keys(t3._combined);
      for (let a7 = 0; a7 < l3.length; a7++) {
        let u3 = parseInt(l3[a7], 10);
        u3 >= e3 && (this._combined[u3 - e3 + i3] = t3._combined[u3]);
      }
    }
    translateToString(t3, e3, i3, r3) {
      e3 = e3 ?? 0, i3 = i3 ?? this.length, t3 && (i3 = Math.min(i3, this.getTrimmedLength())), r3 && (r3.length = 0);
      let n2 = "";
      for (; e3 < i3; ) {
        let o5 = this._data[e3 * B3 + 0], l3 = o5 & 2097151, a7 = o5 & 2097152 ? this._combined[e3] : l3 ? Ce(l3) : we2;
        if (n2 += a7, r3) for (let u3 = 0; u3 < a7.length; ++u3) r3.push(e3);
        e3 += o5 >> 22 || 1;
      }
      return r3 && r3.push(e3), n2;
    }
  };
  function sl(s17, t3, e3, i3, r3, n2) {
    let o5 = [];
    for (let l3 = 0; l3 < s17.length - 1; l3++) {
      let a7 = l3, u3 = s17.get(++a7);
      if (!u3.isWrapped) continue;
      let h4 = [s17.get(l3)];
      for (; a7 < s17.length && u3.isWrapped; ) h4.push(u3), u3 = s17.get(++a7);
      if (!n2 && i3 >= l3 && i3 < a7) {
        l3 += h4.length - 1;
        continue;
      }
      let c3 = 0, d2 = ri(h4, c3, t3), _5 = 1, p3 = 0;
      for (; _5 < h4.length; ) {
        let f4 = ri(h4, _5, t3), A3 = f4 - p3, R = e3 - d2, O4 = Math.min(A3, R);
        h4[c3].copyCellsFrom(h4[_5], p3, d2, O4, false), d2 += O4, d2 === e3 && (c3++, d2 = 0), p3 += O4, p3 === f4 && (_5++, p3 = 0), d2 === 0 && c3 !== 0 && h4[c3 - 1].getWidth(e3 - 1) === 2 && (h4[c3].copyCellsFrom(h4[c3 - 1], e3 - 1, d2++, 1, false), h4[c3 - 1].setCell(e3 - 1, r3));
      }
      h4[c3].replaceCells(d2, e3, r3);
      let m3 = 0;
      for (let f4 = h4.length - 1; f4 > 0 && (f4 > c3 || h4[f4].getTrimmedLength() === 0); f4--) m3++;
      m3 > 0 && (o5.push(l3 + h4.length - m3), o5.push(m3)), l3 += h4.length - 1;
    }
    return o5;
  }
  function ol(s17, t3) {
    let e3 = [], i3 = 0, r3 = t3[i3], n2 = 0;
    for (let o5 = 0; o5 < s17.length; o5++) if (r3 === o5) {
      let l3 = t3[++i3];
      s17.onDeleteEmitter.fire({ index: o5 - n2, amount: l3 }), o5 += l3 - 1, n2 += l3, r3 = t3[++i3];
    } else e3.push(o5);
    return { layout: e3, countRemoved: n2 };
  }
  function ll(s17, t3) {
    let e3 = [];
    for (let i3 = 0; i3 < t3.length; i3++) e3.push(s17.get(t3[i3]));
    for (let i3 = 0; i3 < e3.length; i3++) s17.set(i3, e3[i3]);
    s17.length = t3.length;
  }
  function al(s17, t3, e3) {
    let i3 = [], r3 = s17.map((a7, u3) => ri(s17, u3, t3)).reduce((a7, u3) => a7 + u3), n2 = 0, o5 = 0, l3 = 0;
    for (; l3 < r3; ) {
      if (r3 - l3 < e3) {
        i3.push(r3 - l3);
        break;
      }
      n2 += e3;
      let a7 = ri(s17, o5, t3);
      n2 > a7 && (n2 -= a7, o5++);
      let u3 = s17[o5].getWidth(n2 - 1) === 2;
      u3 && n2--;
      let h4 = u3 ? e3 - 1 : e3;
      i3.push(h4), l3 += h4;
    }
    return i3;
  }
  function ri(s17, t3, e3) {
    if (t3 === s17.length - 1) return s17[t3].getTrimmedLength();
    let i3 = !s17[t3].hasContent(e3 - 1) && s17[t3].getWidth(e3 - 1) === 1, r3 = s17[t3 + 1].getWidth(0) === 2;
    return i3 && r3 ? e3 - 1 : e3;
  }
  var un2 = class un3 {
    constructor(t3) {
      this.line = t3;
      this.isDisposed = false;
      this._disposables = [];
      this._id = un3._nextId++;
      this._onDispose = this.register(new v3());
      this.onDispose = this._onDispose.event;
    }
    get id() {
      return this._id;
    }
    dispose() {
      this.isDisposed || (this.isDisposed = true, this.line = -1, this._onDispose.fire(), Ne2(this._disposables), this._disposables.length = 0);
    }
    register(t3) {
      return this._disposables.push(t3), t3;
    }
  };
  un2._nextId = 1;
  var cn2 = un2;
  var ne2 = {};
  var Je2 = ne2.B;
  ne2[0] = { "`": "\u25C6", a: "\u2592", b: "\u2409", c: "\u240C", d: "\u240D", e: "\u240A", f: "\xB0", g: "\xB1", h: "\u2424", i: "\u240B", j: "\u2518", k: "\u2510", l: "\u250C", m: "\u2514", n: "\u253C", o: "\u23BA", p: "\u23BB", q: "\u2500", r: "\u23BC", s: "\u23BD", t: "\u251C", u: "\u2524", v: "\u2534", w: "\u252C", x: "\u2502", y: "\u2264", z: "\u2265", "{": "\u03C0", "|": "\u2260", "}": "\xA3", "~": "\xB7" };
  ne2.A = { "#": "\xA3" };
  ne2.B = void 0;
  ne2[4] = { "#": "\xA3", "@": "\xBE", "[": "ij", "\\": "\xBD", "]": "|", "{": "\xA8", "|": "f", "}": "\xBC", "~": "\xB4" };
  ne2.C = ne2[5] = { "[": "\xC4", "\\": "\xD6", "]": "\xC5", "^": "\xDC", "`": "\xE9", "{": "\xE4", "|": "\xF6", "}": "\xE5", "~": "\xFC" };
  ne2.R = { "#": "\xA3", "@": "\xE0", "[": "\xB0", "\\": "\xE7", "]": "\xA7", "{": "\xE9", "|": "\xF9", "}": "\xE8", "~": "\xA8" };
  ne2.Q = { "@": "\xE0", "[": "\xE2", "\\": "\xE7", "]": "\xEA", "^": "\xEE", "`": "\xF4", "{": "\xE9", "|": "\xF9", "}": "\xE8", "~": "\xFB" };
  ne2.K = { "@": "\xA7", "[": "\xC4", "\\": "\xD6", "]": "\xDC", "{": "\xE4", "|": "\xF6", "}": "\xFC", "~": "\xDF" };
  ne2.Y = { "#": "\xA3", "@": "\xA7", "[": "\xB0", "\\": "\xE7", "]": "\xE9", "`": "\xF9", "{": "\xE0", "|": "\xF2", "}": "\xE8", "~": "\xEC" };
  ne2.E = ne2[6] = { "@": "\xC4", "[": "\xC6", "\\": "\xD8", "]": "\xC5", "^": "\xDC", "`": "\xE4", "{": "\xE6", "|": "\xF8", "}": "\xE5", "~": "\xFC" };
  ne2.Z = { "#": "\xA3", "@": "\xA7", "[": "\xA1", "\\": "\xD1", "]": "\xBF", "{": "\xB0", "|": "\xF1", "}": "\xE7" };
  ne2.H = ne2[7] = { "@": "\xC9", "[": "\xC4", "\\": "\xD6", "]": "\xC5", "^": "\xDC", "`": "\xE9", "{": "\xE4", "|": "\xF6", "}": "\xE5", "~": "\xFC" };
  ne2["="] = { "#": "\xF9", "@": "\xE0", "[": "\xE9", "\\": "\xE7", "]": "\xEA", "^": "\xEE", _: "\xE8", "`": "\xF4", "{": "\xE4", "|": "\xF6", "}": "\xFC", "~": "\xFB" };
  var cl = 4294967295;
  var $i = class {
    constructor(t3, e3, i3) {
      this._hasScrollback = t3;
      this._optionsService = e3;
      this._bufferService = i3;
      this.ydisp = 0;
      this.ybase = 0;
      this.y = 0;
      this.x = 0;
      this.tabs = {};
      this.savedY = 0;
      this.savedX = 0;
      this.savedCurAttrData = X.clone();
      this.savedCharset = Je2;
      this.markers = [];
      this._nullCell = q2.fromCharData([0, ir2, 1, 0]);
      this._whitespaceCell = q2.fromCharData([0, we2, 1, 32]);
      this._isClearing = false;
      this._memoryCleanupQueue = new Jt2();
      this._memoryCleanupPosition = 0;
      this._cols = this._bufferService.cols, this._rows = this._bufferService.rows, this.lines = new zi(this._getCorrectBufferLength(this._rows)), this.scrollTop = 0, this.scrollBottom = this._rows - 1, this.setupTabStops();
    }
    getNullCell(t3) {
      return t3 ? (this._nullCell.fg = t3.fg, this._nullCell.bg = t3.bg, this._nullCell.extended = t3.extended) : (this._nullCell.fg = 0, this._nullCell.bg = 0, this._nullCell.extended = new rt2()), this._nullCell;
    }
    getWhitespaceCell(t3) {
      return t3 ? (this._whitespaceCell.fg = t3.fg, this._whitespaceCell.bg = t3.bg, this._whitespaceCell.extended = t3.extended) : (this._whitespaceCell.fg = 0, this._whitespaceCell.bg = 0, this._whitespaceCell.extended = new rt2()), this._whitespaceCell;
    }
    getBlankLine(t3, e3) {
      return new Ze(this._bufferService.cols, this.getNullCell(t3), e3);
    }
    get hasScrollback() {
      return this._hasScrollback && this.lines.maxLength > this._rows;
    }
    get isCursorInViewport() {
      let e3 = this.ybase + this.y - this.ydisp;
      return e3 >= 0 && e3 < this._rows;
    }
    _getCorrectBufferLength(t3) {
      if (!this._hasScrollback) return t3;
      let e3 = t3 + this._optionsService.rawOptions.scrollback;
      return e3 > cl ? cl : e3;
    }
    fillViewportRows(t3) {
      if (this.lines.length === 0) {
        t3 === void 0 && (t3 = X);
        let e3 = this._rows;
        for (; e3--; ) this.lines.push(this.getBlankLine(t3));
      }
    }
    clear() {
      this.ydisp = 0, this.ybase = 0, this.y = 0, this.x = 0, this.lines = new zi(this._getCorrectBufferLength(this._rows)), this.scrollTop = 0, this.scrollBottom = this._rows - 1, this.setupTabStops();
    }
    resize(t3, e3) {
      let i3 = this.getNullCell(X), r3 = 0, n2 = this._getCorrectBufferLength(e3);
      if (n2 > this.lines.maxLength && (this.lines.maxLength = n2), this.lines.length > 0) {
        if (this._cols < t3) for (let l3 = 0; l3 < this.lines.length; l3++) r3 += +this.lines.get(l3).resize(t3, i3);
        let o5 = 0;
        if (this._rows < e3) for (let l3 = this._rows; l3 < e3; l3++) this.lines.length < e3 + this.ybase && (this._optionsService.rawOptions.windowsMode || this._optionsService.rawOptions.windowsPty.backend !== void 0 || this._optionsService.rawOptions.windowsPty.buildNumber !== void 0 ? this.lines.push(new Ze(t3, i3)) : this.ybase > 0 && this.lines.length <= this.ybase + this.y + o5 + 1 ? (this.ybase--, o5++, this.ydisp > 0 && this.ydisp--) : this.lines.push(new Ze(t3, i3)));
        else for (let l3 = this._rows; l3 > e3; l3--) this.lines.length > e3 + this.ybase && (this.lines.length > this.ybase + this.y + 1 ? this.lines.pop() : (this.ybase++, this.ydisp++));
        if (n2 < this.lines.maxLength) {
          let l3 = this.lines.length - n2;
          l3 > 0 && (this.lines.trimStart(l3), this.ybase = Math.max(this.ybase - l3, 0), this.ydisp = Math.max(this.ydisp - l3, 0), this.savedY = Math.max(this.savedY - l3, 0)), this.lines.maxLength = n2;
        }
        this.x = Math.min(this.x, t3 - 1), this.y = Math.min(this.y, e3 - 1), o5 && (this.y += o5), this.savedX = Math.min(this.savedX, t3 - 1), this.scrollTop = 0;
      }
      if (this.scrollBottom = e3 - 1, this._isReflowEnabled && (this._reflow(t3, e3), this._cols > t3)) for (let o5 = 0; o5 < this.lines.length; o5++) r3 += +this.lines.get(o5).resize(t3, i3);
      this._cols = t3, this._rows = e3, this._memoryCleanupQueue.clear(), r3 > 0.1 * this.lines.length && (this._memoryCleanupPosition = 0, this._memoryCleanupQueue.enqueue(() => this._batchedMemoryCleanup()));
    }
    _batchedMemoryCleanup() {
      let t3 = true;
      this._memoryCleanupPosition >= this.lines.length && (this._memoryCleanupPosition = 0, t3 = false);
      let e3 = 0;
      for (; this._memoryCleanupPosition < this.lines.length; ) if (e3 += this.lines.get(this._memoryCleanupPosition++).cleanupMemory(), e3 > 100) return true;
      return t3;
    }
    get _isReflowEnabled() {
      let t3 = this._optionsService.rawOptions.windowsPty;
      return t3 && t3.buildNumber ? this._hasScrollback && t3.backend === "conpty" && t3.buildNumber >= 21376 : this._hasScrollback && !this._optionsService.rawOptions.windowsMode;
    }
    _reflow(t3, e3) {
      this._cols !== t3 && (t3 > this._cols ? this._reflowLarger(t3, e3) : this._reflowSmaller(t3, e3));
    }
    _reflowLarger(t3, e3) {
      let i3 = this._optionsService.rawOptions.reflowCursorLine, r3 = sl(this.lines, this._cols, t3, this.ybase + this.y, this.getNullCell(X), i3);
      if (r3.length > 0) {
        let n2 = ol(this.lines, r3);
        ll(this.lines, n2.layout), this._reflowLargerAdjustViewport(t3, e3, n2.countRemoved);
      }
    }
    _reflowLargerAdjustViewport(t3, e3, i3) {
      let r3 = this.getNullCell(X), n2 = i3;
      for (; n2-- > 0; ) this.ybase === 0 ? (this.y > 0 && this.y--, this.lines.length < e3 && this.lines.push(new Ze(t3, r3))) : (this.ydisp === this.ybase && this.ydisp--, this.ybase--);
      this.savedY = Math.max(this.savedY - i3, 0);
    }
    _reflowSmaller(t3, e3) {
      let i3 = this._optionsService.rawOptions.reflowCursorLine, r3 = this.getNullCell(X), n2 = [], o5 = 0;
      for (let l3 = this.lines.length - 1; l3 >= 0; l3--) {
        let a7 = this.lines.get(l3);
        if (!a7 || !a7.isWrapped && a7.getTrimmedLength() <= t3) continue;
        let u3 = [a7];
        for (; a7.isWrapped && l3 > 0; ) a7 = this.lines.get(--l3), u3.unshift(a7);
        if (!i3) {
          let I2 = this.ybase + this.y;
          if (I2 >= l3 && I2 < l3 + u3.length) continue;
        }
        let h4 = u3[u3.length - 1].getTrimmedLength(), c3 = al(u3, this._cols, t3), d2 = c3.length - u3.length, _5;
        this.ybase === 0 && this.y !== this.lines.length - 1 ? _5 = Math.max(0, this.y - this.lines.maxLength + d2) : _5 = Math.max(0, this.lines.length - this.lines.maxLength + d2);
        let p3 = [];
        for (let I2 = 0; I2 < d2; I2++) {
          let k2 = this.getBlankLine(X, true);
          p3.push(k2);
        }
        p3.length > 0 && (n2.push({ start: l3 + u3.length + o5, newLines: p3 }), o5 += p3.length), u3.push(...p3);
        let m3 = c3.length - 1, f4 = c3[m3];
        f4 === 0 && (m3--, f4 = c3[m3]);
        let A3 = u3.length - d2 - 1, R = h4;
        for (; A3 >= 0; ) {
          let I2 = Math.min(R, f4);
          if (u3[m3] === void 0) break;
          if (u3[m3].copyCellsFrom(u3[A3], R - I2, f4 - I2, I2, true), f4 -= I2, f4 === 0 && (m3--, f4 = c3[m3]), R -= I2, R === 0) {
            A3--;
            let k2 = Math.max(A3, 0);
            R = ri(u3, k2, this._cols);
          }
        }
        for (let I2 = 0; I2 < u3.length; I2++) c3[I2] < t3 && u3[I2].setCell(c3[I2], r3);
        let O4 = d2 - _5;
        for (; O4-- > 0; ) this.ybase === 0 ? this.y < e3 - 1 ? (this.y++, this.lines.pop()) : (this.ybase++, this.ydisp++) : this.ybase < Math.min(this.lines.maxLength, this.lines.length + o5) - e3 && (this.ybase === this.ydisp && this.ydisp++, this.ybase++);
        this.savedY = Math.min(this.savedY + d2, this.ybase + e3 - 1);
      }
      if (n2.length > 0) {
        let l3 = [], a7 = [];
        for (let f4 = 0; f4 < this.lines.length; f4++) a7.push(this.lines.get(f4));
        let u3 = this.lines.length, h4 = u3 - 1, c3 = 0, d2 = n2[c3];
        this.lines.length = Math.min(this.lines.maxLength, this.lines.length + o5);
        let _5 = 0;
        for (let f4 = Math.min(this.lines.maxLength - 1, u3 + o5 - 1); f4 >= 0; f4--) if (d2 && d2.start > h4 + _5) {
          for (let A3 = d2.newLines.length - 1; A3 >= 0; A3--) this.lines.set(f4--, d2.newLines[A3]);
          f4++, l3.push({ index: h4 + 1, amount: d2.newLines.length }), _5 += d2.newLines.length, d2 = n2[++c3];
        } else this.lines.set(f4, a7[h4--]);
        let p3 = 0;
        for (let f4 = l3.length - 1; f4 >= 0; f4--) l3[f4].index += p3, this.lines.onInsertEmitter.fire(l3[f4]), p3 += l3[f4].amount;
        let m3 = Math.max(0, u3 + o5 - this.lines.maxLength);
        m3 > 0 && this.lines.onTrimEmitter.fire(m3);
      }
    }
    translateBufferLineToString(t3, e3, i3 = 0, r3) {
      let n2 = this.lines.get(t3);
      return n2 ? n2.translateToString(e3, i3, r3) : "";
    }
    getWrappedRangeForLine(t3) {
      let e3 = t3, i3 = t3;
      for (; e3 > 0 && this.lines.get(e3).isWrapped; ) e3--;
      for (; i3 + 1 < this.lines.length && this.lines.get(i3 + 1).isWrapped; ) i3++;
      return { first: e3, last: i3 };
    }
    setupTabStops(t3) {
      for (t3 != null ? this.tabs[t3] || (t3 = this.prevStop(t3)) : (this.tabs = {}, t3 = 0); t3 < this._cols; t3 += this._optionsService.rawOptions.tabStopWidth) this.tabs[t3] = true;
    }
    prevStop(t3) {
      for (t3 == null && (t3 = this.x); !this.tabs[--t3] && t3 > 0; ) ;
      return t3 >= this._cols ? this._cols - 1 : t3 < 0 ? 0 : t3;
    }
    nextStop(t3) {
      for (t3 == null && (t3 = this.x); !this.tabs[++t3] && t3 < this._cols; ) ;
      return t3 >= this._cols ? this._cols - 1 : t3 < 0 ? 0 : t3;
    }
    clearMarkers(t3) {
      this._isClearing = true;
      for (let e3 = 0; e3 < this.markers.length; e3++) this.markers[e3].line === t3 && (this.markers[e3].dispose(), this.markers.splice(e3--, 1));
      this._isClearing = false;
    }
    clearAllMarkers() {
      this._isClearing = true;
      for (let t3 = 0; t3 < this.markers.length; t3++) this.markers[t3].dispose();
      this.markers.length = 0, this._isClearing = false;
    }
    addMarker(t3) {
      let e3 = new cn2(t3);
      return this.markers.push(e3), e3.register(this.lines.onTrim((i3) => {
        e3.line -= i3, e3.line < 0 && e3.dispose();
      })), e3.register(this.lines.onInsert((i3) => {
        e3.line >= i3.index && (e3.line += i3.amount);
      })), e3.register(this.lines.onDelete((i3) => {
        e3.line >= i3.index && e3.line < i3.index + i3.amount && e3.dispose(), e3.line > i3.index && (e3.line -= i3.amount);
      })), e3.register(e3.onDispose(() => this._removeMarker(e3))), e3;
    }
    _removeMarker(t3) {
      this._isClearing || this.markers.splice(this.markers.indexOf(t3), 1);
    }
  };
  var hn2 = class extends D4 {
    constructor(e3, i3) {
      super();
      this._optionsService = e3;
      this._bufferService = i3;
      this._onBufferActivate = this._register(new v3());
      this.onBufferActivate = this._onBufferActivate.event;
      this.reset(), this._register(this._optionsService.onSpecificOptionChange("scrollback", () => this.resize(this._bufferService.cols, this._bufferService.rows))), this._register(this._optionsService.onSpecificOptionChange("tabStopWidth", () => this.setupTabStops()));
    }
    reset() {
      this._normal = new $i(true, this._optionsService, this._bufferService), this._normal.fillViewportRows(), this._alt = new $i(false, this._optionsService, this._bufferService), this._activeBuffer = this._normal, this._onBufferActivate.fire({ activeBuffer: this._normal, inactiveBuffer: this._alt }), this.setupTabStops();
    }
    get alt() {
      return this._alt;
    }
    get active() {
      return this._activeBuffer;
    }
    get normal() {
      return this._normal;
    }
    activateNormalBuffer() {
      this._activeBuffer !== this._normal && (this._normal.x = this._alt.x, this._normal.y = this._alt.y, this._alt.clearAllMarkers(), this._alt.clear(), this._activeBuffer = this._normal, this._onBufferActivate.fire({ activeBuffer: this._normal, inactiveBuffer: this._alt }));
    }
    activateAltBuffer(e3) {
      this._activeBuffer !== this._alt && (this._alt.fillViewportRows(e3), this._alt.x = this._normal.x, this._alt.y = this._normal.y, this._activeBuffer = this._alt, this._onBufferActivate.fire({ activeBuffer: this._alt, inactiveBuffer: this._normal }));
    }
    resize(e3, i3) {
      this._normal.resize(e3, i3), this._alt.resize(e3, i3), this.setupTabStops(e3);
    }
    setupTabStops(e3) {
      this._normal.setupTabStops(e3), this._alt.setupTabStops(e3);
    }
  };
  var ks2 = 2;
  var Cs = 1;
  var ni = class extends D4 {
    constructor(e3) {
      super();
      this.isUserScrolling = false;
      this._onResize = this._register(new v3());
      this.onResize = this._onResize.event;
      this._onScroll = this._register(new v3());
      this.onScroll = this._onScroll.event;
      this.cols = Math.max(e3.rawOptions.cols || 0, ks2), this.rows = Math.max(e3.rawOptions.rows || 0, Cs), this.buffers = this._register(new hn2(e3, this)), this._register(this.buffers.onBufferActivate((i3) => {
        this._onScroll.fire(i3.activeBuffer.ydisp);
      }));
    }
    get buffer() {
      return this.buffers.active;
    }
    resize(e3, i3) {
      let r3 = this.cols !== e3, n2 = this.rows !== i3;
      this.cols = e3, this.rows = i3, this.buffers.resize(e3, i3), this._onResize.fire({ cols: e3, rows: i3, colsChanged: r3, rowsChanged: n2 });
    }
    reset() {
      this.buffers.reset(), this.isUserScrolling = false;
    }
    scroll(e3, i3 = false) {
      let r3 = this.buffer, n2;
      n2 = this._cachedBlankLine, (!n2 || n2.length !== this.cols || n2.getFg(0) !== e3.fg || n2.getBg(0) !== e3.bg) && (n2 = r3.getBlankLine(e3, i3), this._cachedBlankLine = n2), n2.isWrapped = i3;
      let o5 = r3.ybase + r3.scrollTop, l3 = r3.ybase + r3.scrollBottom;
      if (r3.scrollTop === 0) {
        let a7 = r3.lines.isFull;
        l3 === r3.lines.length - 1 ? a7 ? r3.lines.recycle().copyFrom(n2) : r3.lines.push(n2.clone()) : r3.lines.splice(l3 + 1, 0, n2.clone()), a7 ? this.isUserScrolling && (r3.ydisp = Math.max(r3.ydisp - 1, 0)) : (r3.ybase++, this.isUserScrolling || r3.ydisp++);
      } else {
        let a7 = l3 - o5 + 1;
        r3.lines.shiftElements(o5 + 1, a7 - 1, -1), r3.lines.set(l3, n2.clone());
      }
      this.isUserScrolling || (r3.ydisp = r3.ybase), this._onScroll.fire(r3.ydisp);
    }
    scrollLines(e3, i3) {
      let r3 = this.buffer;
      if (e3 < 0) {
        if (r3.ydisp === 0) return;
        this.isUserScrolling = true;
      } else e3 + r3.ydisp >= r3.ybase && (this.isUserScrolling = false);
      let n2 = r3.ydisp;
      r3.ydisp = Math.max(Math.min(r3.ydisp + e3, r3.ybase), 0), n2 !== r3.ydisp && (i3 || this._onScroll.fire(r3.ydisp));
    }
  };
  ni = M([S2(0, H3)], ni);
  var si = { cols: 80, rows: 24, cursorBlink: false, cursorStyle: "block", cursorWidth: 1, cursorInactiveStyle: "outline", customGlyphs: true, drawBoldTextInBrightColors: true, documentOverride: null, fastScrollModifier: "alt", fastScrollSensitivity: 5, fontFamily: "monospace", fontSize: 15, fontWeight: "normal", fontWeightBold: "bold", ignoreBracketedPasteMode: false, lineHeight: 1, letterSpacing: 0, linkHandler: null, logLevel: "info", logger: null, scrollback: 1e3, scrollOnEraseInDisplay: false, scrollOnUserInput: true, scrollSensitivity: 1, screenReaderMode: false, smoothScrollDuration: 0, macOptionIsMeta: false, macOptionClickForcesSelection: false, minimumContrastRatio: 1, disableStdin: false, allowProposedApi: false, allowTransparency: false, tabStopWidth: 8, theme: {}, reflowCursorLine: false, rescaleOverlappingGlyphs: false, rightClickSelectsWord: Zt2, windowOptions: {}, windowsMode: false, windowsPty: {}, wordSeparator: " ()[]{}',\"`", altClickMovesCursor: true, convertEol: false, termName: "xterm", cancelEvents: false, overviewRuler: {} };
  var nc = ["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"];
  var dn2 = class extends D4 {
    constructor(e3) {
      super();
      this._onOptionChange = this._register(new v3());
      this.onOptionChange = this._onOptionChange.event;
      let i3 = { ...si };
      for (let r3 in e3) if (r3 in i3) try {
        let n2 = e3[r3];
        i3[r3] = this._sanitizeAndValidateOption(r3, n2);
      } catch (n2) {
        console.error(n2);
      }
      this.rawOptions = i3, this.options = { ...i3 }, this._setupOptions(), this._register(C3(() => {
        this.rawOptions.linkHandler = null, this.rawOptions.documentOverride = null;
      }));
    }
    onSpecificOptionChange(e3, i3) {
      return this.onOptionChange((r3) => {
        r3 === e3 && i3(this.rawOptions[e3]);
      });
    }
    onMultipleOptionChange(e3, i3) {
      return this.onOptionChange((r3) => {
        e3.indexOf(r3) !== -1 && i3();
      });
    }
    _setupOptions() {
      let e3 = (r3) => {
        if (!(r3 in si)) throw new Error(`No option with key "${r3}"`);
        return this.rawOptions[r3];
      }, i3 = (r3, n2) => {
        if (!(r3 in si)) throw new Error(`No option with key "${r3}"`);
        n2 = this._sanitizeAndValidateOption(r3, n2), this.rawOptions[r3] !== n2 && (this.rawOptions[r3] = n2, this._onOptionChange.fire(r3));
      };
      for (let r3 in this.rawOptions) {
        let n2 = { get: e3.bind(this, r3), set: i3.bind(this, r3) };
        Object.defineProperty(this.options, r3, n2);
      }
    }
    _sanitizeAndValidateOption(e3, i3) {
      switch (e3) {
        case "cursorStyle":
          if (i3 || (i3 = si[e3]), !sc(i3)) throw new Error(`"${i3}" is not a valid value for ${e3}`);
          break;
        case "wordSeparator":
          i3 || (i3 = si[e3]);
          break;
        case "fontWeight":
        case "fontWeightBold":
          if (typeof i3 == "number" && 1 <= i3 && i3 <= 1e3) break;
          i3 = nc.includes(i3) ? i3 : si[e3];
          break;
        case "cursorWidth":
          i3 = Math.floor(i3);
        case "lineHeight":
        case "tabStopWidth":
          if (i3 < 1) throw new Error(`${e3} cannot be less than 1, value: ${i3}`);
          break;
        case "minimumContrastRatio":
          i3 = Math.max(1, Math.min(21, Math.round(i3 * 10) / 10));
          break;
        case "scrollback":
          if (i3 = Math.min(i3, 4294967295), i3 < 0) throw new Error(`${e3} cannot be less than 0, value: ${i3}`);
          break;
        case "fastScrollSensitivity":
        case "scrollSensitivity":
          if (i3 <= 0) throw new Error(`${e3} cannot be less than or equal to 0, value: ${i3}`);
          break;
        case "rows":
        case "cols":
          if (!i3 && i3 !== 0) throw new Error(`${e3} must be numeric, value: ${i3}`);
          break;
        case "windowsPty":
          i3 = i3 ?? {};
          break;
      }
      return i3;
    }
  };
  function sc(s17) {
    return s17 === "block" || s17 === "underline" || s17 === "bar";
  }
  function oi(s17, t3 = 5) {
    if (typeof s17 != "object") return s17;
    let e3 = Array.isArray(s17) ? [] : {};
    for (let i3 in s17) e3[i3] = t3 <= 1 ? s17[i3] : s17[i3] && oi(s17[i3], t3 - 1);
    return e3;
  }
  var ul = Object.freeze({ insertMode: false });
  var hl = Object.freeze({ applicationCursorKeys: false, applicationKeypad: false, bracketedPasteMode: false, cursorBlink: void 0, cursorStyle: void 0, origin: false, reverseWraparound: false, sendFocus: false, synchronizedOutput: false, wraparound: true });
  var li = class extends D4 {
    constructor(e3, i3, r3) {
      super();
      this._bufferService = e3;
      this._logService = i3;
      this._optionsService = r3;
      this.isCursorInitialized = false;
      this.isCursorHidden = false;
      this._onData = this._register(new v3());
      this.onData = this._onData.event;
      this._onUserInput = this._register(new v3());
      this.onUserInput = this._onUserInput.event;
      this._onBinary = this._register(new v3());
      this.onBinary = this._onBinary.event;
      this._onRequestScrollToBottom = this._register(new v3());
      this.onRequestScrollToBottom = this._onRequestScrollToBottom.event;
      this.modes = oi(ul), this.decPrivateModes = oi(hl);
    }
    reset() {
      this.modes = oi(ul), this.decPrivateModes = oi(hl);
    }
    triggerDataEvent(e3, i3 = false) {
      if (this._optionsService.rawOptions.disableStdin) return;
      let r3 = this._bufferService.buffer;
      i3 && this._optionsService.rawOptions.scrollOnUserInput && r3.ybase !== r3.ydisp && this._onRequestScrollToBottom.fire(), i3 && this._onUserInput.fire(), this._logService.debug(`sending data "${e3}"`), this._logService.trace("sending data (codes)", () => e3.split("").map((n2) => n2.charCodeAt(0))), this._onData.fire(e3);
    }
    triggerBinaryEvent(e3) {
      this._optionsService.rawOptions.disableStdin || (this._logService.debug(`sending binary "${e3}"`), this._logService.trace("sending binary (codes)", () => e3.split("").map((i3) => i3.charCodeAt(0))), this._onBinary.fire(e3));
    }
  };
  li = M([S2(0, F2), S2(1, nr2), S2(2, H3)], li);
  var dl = { NONE: { events: 0, restrict: () => false }, X10: { events: 1, restrict: (s17) => s17.button === 4 || s17.action !== 1 ? false : (s17.ctrl = false, s17.alt = false, s17.shift = false, true) }, VT200: { events: 19, restrict: (s17) => s17.action !== 32 }, DRAG: { events: 23, restrict: (s17) => !(s17.action === 32 && s17.button === 3) }, ANY: { events: 31, restrict: (s17) => true } };
  function Ms(s17, t3) {
    let e3 = (s17.ctrl ? 16 : 0) | (s17.shift ? 4 : 0) | (s17.alt ? 8 : 0);
    return s17.button === 4 ? (e3 |= 64, e3 |= s17.action) : (e3 |= s17.button & 3, s17.button & 4 && (e3 |= 64), s17.button & 8 && (e3 |= 128), s17.action === 32 ? e3 |= 32 : s17.action === 0 && !t3 && (e3 |= 3)), e3;
  }
  var Ps = String.fromCharCode;
  var fl = { DEFAULT: (s17) => {
    let t3 = [Ms(s17, false) + 32, s17.col + 32, s17.row + 32];
    return t3[0] > 255 || t3[1] > 255 || t3[2] > 255 ? "" : `\x1B[M${Ps(t3[0])}${Ps(t3[1])}${Ps(t3[2])}`;
  }, SGR: (s17) => {
    let t3 = s17.action === 0 && s17.button !== 4 ? "m" : "M";
    return `\x1B[<${Ms(s17, true)};${s17.col};${s17.row}${t3}`;
  }, SGR_PIXELS: (s17) => {
    let t3 = s17.action === 0 && s17.button !== 4 ? "m" : "M";
    return `\x1B[<${Ms(s17, true)};${s17.x};${s17.y}${t3}`;
  } };
  var ai = class extends D4 {
    constructor(e3, i3, r3) {
      super();
      this._bufferService = e3;
      this._coreService = i3;
      this._optionsService = r3;
      this._protocols = {};
      this._encodings = {};
      this._activeProtocol = "";
      this._activeEncoding = "";
      this._lastEvent = null;
      this._wheelPartialScroll = 0;
      this._onProtocolChange = this._register(new v3());
      this.onProtocolChange = this._onProtocolChange.event;
      for (let n2 of Object.keys(dl)) this.addProtocol(n2, dl[n2]);
      for (let n2 of Object.keys(fl)) this.addEncoding(n2, fl[n2]);
      this.reset();
    }
    addProtocol(e3, i3) {
      this._protocols[e3] = i3;
    }
    addEncoding(e3, i3) {
      this._encodings[e3] = i3;
    }
    get activeProtocol() {
      return this._activeProtocol;
    }
    get areMouseEventsActive() {
      return this._protocols[this._activeProtocol].events !== 0;
    }
    set activeProtocol(e3) {
      if (!this._protocols[e3]) throw new Error(`unknown protocol "${e3}"`);
      this._activeProtocol = e3, this._onProtocolChange.fire(this._protocols[e3].events);
    }
    get activeEncoding() {
      return this._activeEncoding;
    }
    set activeEncoding(e3) {
      if (!this._encodings[e3]) throw new Error(`unknown encoding "${e3}"`);
      this._activeEncoding = e3;
    }
    reset() {
      this.activeProtocol = "NONE", this.activeEncoding = "DEFAULT", this._lastEvent = null, this._wheelPartialScroll = 0;
    }
    consumeWheelEvent(e3, i3, r3) {
      if (e3.deltaY === 0 || e3.shiftKey || i3 === void 0 || r3 === void 0) return 0;
      let n2 = i3 / r3, o5 = this._applyScrollModifier(e3.deltaY, e3);
      return e3.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? (o5 /= n2 + 0, Math.abs(e3.deltaY) < 50 && (o5 *= 0.3), this._wheelPartialScroll += o5, o5 = Math.floor(Math.abs(this._wheelPartialScroll)) * (this._wheelPartialScroll > 0 ? 1 : -1), this._wheelPartialScroll %= 1) : e3.deltaMode === WheelEvent.DOM_DELTA_PAGE && (o5 *= this._bufferService.rows), o5;
    }
    _applyScrollModifier(e3, i3) {
      return i3.altKey || i3.ctrlKey || i3.shiftKey ? e3 * this._optionsService.rawOptions.fastScrollSensitivity * this._optionsService.rawOptions.scrollSensitivity : e3 * this._optionsService.rawOptions.scrollSensitivity;
    }
    triggerMouseEvent(e3) {
      if (e3.col < 0 || e3.col >= this._bufferService.cols || e3.row < 0 || e3.row >= this._bufferService.rows || e3.button === 4 && e3.action === 32 || e3.button === 3 && e3.action !== 32 || e3.button !== 4 && (e3.action === 2 || e3.action === 3) || (e3.col++, e3.row++, e3.action === 32 && this._lastEvent && this._equalEvents(this._lastEvent, e3, this._activeEncoding === "SGR_PIXELS")) || !this._protocols[this._activeProtocol].restrict(e3)) return false;
      let i3 = this._encodings[this._activeEncoding](e3);
      return i3 && (this._activeEncoding === "DEFAULT" ? this._coreService.triggerBinaryEvent(i3) : this._coreService.triggerDataEvent(i3, true)), this._lastEvent = e3, true;
    }
    explainEvents(e3) {
      return { down: !!(e3 & 1), up: !!(e3 & 2), drag: !!(e3 & 4), move: !!(e3 & 8), wheel: !!(e3 & 16) };
    }
    _equalEvents(e3, i3, r3) {
      if (r3) {
        if (e3.x !== i3.x || e3.y !== i3.y) return false;
      } else if (e3.col !== i3.col || e3.row !== i3.row) return false;
      return !(e3.button !== i3.button || e3.action !== i3.action || e3.ctrl !== i3.ctrl || e3.alt !== i3.alt || e3.shift !== i3.shift);
    }
  };
  ai = M([S2(0, F2), S2(1, ge2), S2(2, H3)], ai);
  var Os = [[768, 879], [1155, 1158], [1160, 1161], [1425, 1469], [1471, 1471], [1473, 1474], [1476, 1477], [1479, 1479], [1536, 1539], [1552, 1557], [1611, 1630], [1648, 1648], [1750, 1764], [1767, 1768], [1770, 1773], [1807, 1807], [1809, 1809], [1840, 1866], [1958, 1968], [2027, 2035], [2305, 2306], [2364, 2364], [2369, 2376], [2381, 2381], [2385, 2388], [2402, 2403], [2433, 2433], [2492, 2492], [2497, 2500], [2509, 2509], [2530, 2531], [2561, 2562], [2620, 2620], [2625, 2626], [2631, 2632], [2635, 2637], [2672, 2673], [2689, 2690], [2748, 2748], [2753, 2757], [2759, 2760], [2765, 2765], [2786, 2787], [2817, 2817], [2876, 2876], [2879, 2879], [2881, 2883], [2893, 2893], [2902, 2902], [2946, 2946], [3008, 3008], [3021, 3021], [3134, 3136], [3142, 3144], [3146, 3149], [3157, 3158], [3260, 3260], [3263, 3263], [3270, 3270], [3276, 3277], [3298, 3299], [3393, 3395], [3405, 3405], [3530, 3530], [3538, 3540], [3542, 3542], [3633, 3633], [3636, 3642], [3655, 3662], [3761, 3761], [3764, 3769], [3771, 3772], [3784, 3789], [3864, 3865], [3893, 3893], [3895, 3895], [3897, 3897], [3953, 3966], [3968, 3972], [3974, 3975], [3984, 3991], [3993, 4028], [4038, 4038], [4141, 4144], [4146, 4146], [4150, 4151], [4153, 4153], [4184, 4185], [4448, 4607], [4959, 4959], [5906, 5908], [5938, 5940], [5970, 5971], [6002, 6003], [6068, 6069], [6071, 6077], [6086, 6086], [6089, 6099], [6109, 6109], [6155, 6157], [6313, 6313], [6432, 6434], [6439, 6440], [6450, 6450], [6457, 6459], [6679, 6680], [6912, 6915], [6964, 6964], [6966, 6970], [6972, 6972], [6978, 6978], [7019, 7027], [7616, 7626], [7678, 7679], [8203, 8207], [8234, 8238], [8288, 8291], [8298, 8303], [8400, 8431], [12330, 12335], [12441, 12442], [43014, 43014], [43019, 43019], [43045, 43046], [64286, 64286], [65024, 65039], [65056, 65059], [65279, 65279], [65529, 65531]];
  var ac = [[68097, 68099], [68101, 68102], [68108, 68111], [68152, 68154], [68159, 68159], [119143, 119145], [119155, 119170], [119173, 119179], [119210, 119213], [119362, 119364], [917505, 917505], [917536, 917631], [917760, 917999]];
  var se;
  function cc(s17, t3) {
    let e3 = 0, i3 = t3.length - 1, r3;
    if (s17 < t3[0][0] || s17 > t3[i3][1]) return false;
    for (; i3 >= e3; ) if (r3 = e3 + i3 >> 1, s17 > t3[r3][1]) e3 = r3 + 1;
    else if (s17 < t3[r3][0]) i3 = r3 - 1;
    else return true;
    return false;
  }
  var fn2 = class {
    constructor() {
      this.version = "6";
      if (!se) {
        se = new Uint8Array(65536), se.fill(1), se[0] = 0, se.fill(0, 1, 32), se.fill(0, 127, 160), se.fill(2, 4352, 4448), se[9001] = 2, se[9002] = 2, se.fill(2, 11904, 42192), se[12351] = 1, se.fill(2, 44032, 55204), se.fill(2, 63744, 64256), se.fill(2, 65040, 65050), se.fill(2, 65072, 65136), se.fill(2, 65280, 65377), se.fill(2, 65504, 65511);
        for (let t3 = 0; t3 < Os.length; ++t3) se.fill(0, Os[t3][0], Os[t3][1] + 1);
      }
    }
    wcwidth(t3) {
      return t3 < 32 ? 0 : t3 < 127 ? 1 : t3 < 65536 ? se[t3] : cc(t3, ac) ? 0 : t3 >= 131072 && t3 <= 196605 || t3 >= 196608 && t3 <= 262141 ? 2 : 1;
    }
    charProperties(t3, e3) {
      let i3 = this.wcwidth(t3), r3 = i3 === 0 && e3 !== 0;
      if (r3) {
        let n2 = Ae2.extractWidth(e3);
        n2 === 0 ? r3 = false : n2 > i3 && (i3 = n2);
      }
      return Ae2.createPropertyValue(0, i3, r3);
    }
  };
  var Ae2 = class s15 {
    constructor() {
      this._providers = /* @__PURE__ */ Object.create(null);
      this._active = "";
      this._onChange = new v3();
      this.onChange = this._onChange.event;
      let t3 = new fn2();
      this.register(t3), this._active = t3.version, this._activeProvider = t3;
    }
    static extractShouldJoin(t3) {
      return (t3 & 1) !== 0;
    }
    static extractWidth(t3) {
      return t3 >> 1 & 3;
    }
    static extractCharKind(t3) {
      return t3 >> 3;
    }
    static createPropertyValue(t3, e3, i3 = false) {
      return (t3 & 16777215) << 3 | (e3 & 3) << 1 | (i3 ? 1 : 0);
    }
    dispose() {
      this._onChange.dispose();
    }
    get versions() {
      return Object.keys(this._providers);
    }
    get activeVersion() {
      return this._active;
    }
    set activeVersion(t3) {
      if (!this._providers[t3]) throw new Error(`unknown Unicode version "${t3}"`);
      this._active = t3, this._activeProvider = this._providers[t3], this._onChange.fire(t3);
    }
    register(t3) {
      this._providers[t3.version] = t3;
    }
    wcwidth(t3) {
      return this._activeProvider.wcwidth(t3);
    }
    getStringCellWidth(t3) {
      let e3 = 0, i3 = 0, r3 = t3.length;
      for (let n2 = 0; n2 < r3; ++n2) {
        let o5 = t3.charCodeAt(n2);
        if (55296 <= o5 && o5 <= 56319) {
          if (++n2 >= r3) return e3 + this.wcwidth(o5);
          let u3 = t3.charCodeAt(n2);
          56320 <= u3 && u3 <= 57343 ? o5 = (o5 - 55296) * 1024 + u3 - 56320 + 65536 : e3 += this.wcwidth(u3);
        }
        let l3 = this.charProperties(o5, i3), a7 = s15.extractWidth(l3);
        s15.extractShouldJoin(l3) && (a7 -= s15.extractWidth(i3)), e3 += a7, i3 = l3;
      }
      return e3;
    }
    charProperties(t3, e3) {
      return this._activeProvider.charProperties(t3, e3);
    }
  };
  var pn2 = class {
    constructor() {
      this.glevel = 0;
      this._charsets = [];
    }
    reset() {
      this.charset = void 0, this._charsets = [], this.glevel = 0;
    }
    setgLevel(t3) {
      this.glevel = t3, this.charset = this._charsets[t3];
    }
    setgCharset(t3, e3) {
      this._charsets[t3] = e3, this.glevel === t3 && (this.charset = e3);
    }
  };
  function Bs(s17) {
    let e3 = s17.buffer.lines.get(s17.buffer.ybase + s17.buffer.y - 1)?.get(s17.cols - 1), i3 = s17.buffer.lines.get(s17.buffer.ybase + s17.buffer.y);
    i3 && e3 && (i3.isWrapped = e3[3] !== 0 && e3[3] !== 32);
  }
  var Vi = 2147483647;
  var uc = 256;
  var ci = class s16 {
    constructor(t3 = 32, e3 = 32) {
      this.maxLength = t3;
      this.maxSubParamsLength = e3;
      if (e3 > uc) throw new Error("maxSubParamsLength must not be greater than 256");
      this.params = new Int32Array(t3), this.length = 0, this._subParams = new Int32Array(e3), this._subParamsLength = 0, this._subParamsIdx = new Uint16Array(t3), this._rejectDigits = false, this._rejectSubDigits = false, this._digitIsSub = false;
    }
    static fromArray(t3) {
      let e3 = new s16();
      if (!t3.length) return e3;
      for (let i3 = Array.isArray(t3[0]) ? 1 : 0; i3 < t3.length; ++i3) {
        let r3 = t3[i3];
        if (Array.isArray(r3)) for (let n2 = 0; n2 < r3.length; ++n2) e3.addSubParam(r3[n2]);
        else e3.addParam(r3);
      }
      return e3;
    }
    clone() {
      let t3 = new s16(this.maxLength, this.maxSubParamsLength);
      return t3.params.set(this.params), t3.length = this.length, t3._subParams.set(this._subParams), t3._subParamsLength = this._subParamsLength, t3._subParamsIdx.set(this._subParamsIdx), t3._rejectDigits = this._rejectDigits, t3._rejectSubDigits = this._rejectSubDigits, t3._digitIsSub = this._digitIsSub, t3;
    }
    toArray() {
      let t3 = [];
      for (let e3 = 0; e3 < this.length; ++e3) {
        t3.push(this.params[e3]);
        let i3 = this._subParamsIdx[e3] >> 8, r3 = this._subParamsIdx[e3] & 255;
        r3 - i3 > 0 && t3.push(Array.prototype.slice.call(this._subParams, i3, r3));
      }
      return t3;
    }
    reset() {
      this.length = 0, this._subParamsLength = 0, this._rejectDigits = false, this._rejectSubDigits = false, this._digitIsSub = false;
    }
    addParam(t3) {
      if (this._digitIsSub = false, this.length >= this.maxLength) {
        this._rejectDigits = true;
        return;
      }
      if (t3 < -1) throw new Error("values lesser than -1 are not allowed");
      this._subParamsIdx[this.length] = this._subParamsLength << 8 | this._subParamsLength, this.params[this.length++] = t3 > Vi ? Vi : t3;
    }
    addSubParam(t3) {
      if (this._digitIsSub = true, !!this.length) {
        if (this._rejectDigits || this._subParamsLength >= this.maxSubParamsLength) {
          this._rejectSubDigits = true;
          return;
        }
        if (t3 < -1) throw new Error("values lesser than -1 are not allowed");
        this._subParams[this._subParamsLength++] = t3 > Vi ? Vi : t3, this._subParamsIdx[this.length - 1]++;
      }
    }
    hasSubParams(t3) {
      return (this._subParamsIdx[t3] & 255) - (this._subParamsIdx[t3] >> 8) > 0;
    }
    getSubParams(t3) {
      let e3 = this._subParamsIdx[t3] >> 8, i3 = this._subParamsIdx[t3] & 255;
      return i3 - e3 > 0 ? this._subParams.subarray(e3, i3) : null;
    }
    getSubParamsAll() {
      let t3 = {};
      for (let e3 = 0; e3 < this.length; ++e3) {
        let i3 = this._subParamsIdx[e3] >> 8, r3 = this._subParamsIdx[e3] & 255;
        r3 - i3 > 0 && (t3[e3] = this._subParams.slice(i3, r3));
      }
      return t3;
    }
    addDigit(t3) {
      let e3;
      if (this._rejectDigits || !(e3 = this._digitIsSub ? this._subParamsLength : this.length) || this._digitIsSub && this._rejectSubDigits) return;
      let i3 = this._digitIsSub ? this._subParams : this.params, r3 = i3[e3 - 1];
      i3[e3 - 1] = ~r3 ? Math.min(r3 * 10 + t3, Vi) : t3;
    }
  };
  var qi = [];
  var mn2 = class {
    constructor() {
      this._state = 0;
      this._active = qi;
      this._id = -1;
      this._handlers = /* @__PURE__ */ Object.create(null);
      this._handlerFb = () => {
      };
      this._stack = { paused: false, loopPosition: 0, fallThrough: false };
    }
    registerHandler(t3, e3) {
      this._handlers[t3] === void 0 && (this._handlers[t3] = []);
      let i3 = this._handlers[t3];
      return i3.push(e3), { dispose: () => {
        let r3 = i3.indexOf(e3);
        r3 !== -1 && i3.splice(r3, 1);
      } };
    }
    clearHandler(t3) {
      this._handlers[t3] && delete this._handlers[t3];
    }
    setHandlerFallback(t3) {
      this._handlerFb = t3;
    }
    dispose() {
      this._handlers = /* @__PURE__ */ Object.create(null), this._handlerFb = () => {
      }, this._active = qi;
    }
    reset() {
      if (this._state === 2) for (let t3 = this._stack.paused ? this._stack.loopPosition - 1 : this._active.length - 1; t3 >= 0; --t3) this._active[t3].end(false);
      this._stack.paused = false, this._active = qi, this._id = -1, this._state = 0;
    }
    _start() {
      if (this._active = this._handlers[this._id] || qi, !this._active.length) this._handlerFb(this._id, "START");
      else for (let t3 = this._active.length - 1; t3 >= 0; t3--) this._active[t3].start();
    }
    _put(t3, e3, i3) {
      if (!this._active.length) this._handlerFb(this._id, "PUT", It2(t3, e3, i3));
      else for (let r3 = this._active.length - 1; r3 >= 0; r3--) this._active[r3].put(t3, e3, i3);
    }
    start() {
      this.reset(), this._state = 1;
    }
    put(t3, e3, i3) {
      if (this._state !== 3) {
        if (this._state === 1) for (; e3 < i3; ) {
          let r3 = t3[e3++];
          if (r3 === 59) {
            this._state = 2, this._start();
            break;
          }
          if (r3 < 48 || 57 < r3) {
            this._state = 3;
            return;
          }
          this._id === -1 && (this._id = 0), this._id = this._id * 10 + r3 - 48;
        }
        this._state === 2 && i3 - e3 > 0 && this._put(t3, e3, i3);
      }
    }
    end(t3, e3 = true) {
      if (this._state !== 0) {
        if (this._state !== 3) if (this._state === 1 && this._start(), !this._active.length) this._handlerFb(this._id, "END", t3);
        else {
          let i3 = false, r3 = this._active.length - 1, n2 = false;
          if (this._stack.paused && (r3 = this._stack.loopPosition - 1, i3 = e3, n2 = this._stack.fallThrough, this._stack.paused = false), !n2 && i3 === false) {
            for (; r3 >= 0 && (i3 = this._active[r3].end(t3), i3 !== true); r3--) if (i3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = r3, this._stack.fallThrough = false, i3;
            r3--;
          }
          for (; r3 >= 0; r3--) if (i3 = this._active[r3].end(false), i3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = r3, this._stack.fallThrough = true, i3;
        }
        this._active = qi, this._id = -1, this._state = 0;
      }
    }
  };
  var pe = class {
    constructor(t3) {
      this._handler = t3;
      this._data = "";
      this._hitLimit = false;
    }
    start() {
      this._data = "", this._hitLimit = false;
    }
    put(t3, e3, i3) {
      this._hitLimit || (this._data += It2(t3, e3, i3), this._data.length > 1e7 && (this._data = "", this._hitLimit = true));
    }
    end(t3) {
      let e3 = false;
      if (this._hitLimit) e3 = false;
      else if (t3 && (e3 = this._handler(this._data), e3 instanceof Promise)) return e3.then((i3) => (this._data = "", this._hitLimit = false, i3));
      return this._data = "", this._hitLimit = false, e3;
    }
  };
  var Yi = [];
  var _n2 = class {
    constructor() {
      this._handlers = /* @__PURE__ */ Object.create(null);
      this._active = Yi;
      this._ident = 0;
      this._handlerFb = () => {
      };
      this._stack = { paused: false, loopPosition: 0, fallThrough: false };
    }
    dispose() {
      this._handlers = /* @__PURE__ */ Object.create(null), this._handlerFb = () => {
      }, this._active = Yi;
    }
    registerHandler(t3, e3) {
      this._handlers[t3] === void 0 && (this._handlers[t3] = []);
      let i3 = this._handlers[t3];
      return i3.push(e3), { dispose: () => {
        let r3 = i3.indexOf(e3);
        r3 !== -1 && i3.splice(r3, 1);
      } };
    }
    clearHandler(t3) {
      this._handlers[t3] && delete this._handlers[t3];
    }
    setHandlerFallback(t3) {
      this._handlerFb = t3;
    }
    reset() {
      if (this._active.length) for (let t3 = this._stack.paused ? this._stack.loopPosition - 1 : this._active.length - 1; t3 >= 0; --t3) this._active[t3].unhook(false);
      this._stack.paused = false, this._active = Yi, this._ident = 0;
    }
    hook(t3, e3) {
      if (this.reset(), this._ident = t3, this._active = this._handlers[t3] || Yi, !this._active.length) this._handlerFb(this._ident, "HOOK", e3);
      else for (let i3 = this._active.length - 1; i3 >= 0; i3--) this._active[i3].hook(e3);
    }
    put(t3, e3, i3) {
      if (!this._active.length) this._handlerFb(this._ident, "PUT", It2(t3, e3, i3));
      else for (let r3 = this._active.length - 1; r3 >= 0; r3--) this._active[r3].put(t3, e3, i3);
    }
    unhook(t3, e3 = true) {
      if (!this._active.length) this._handlerFb(this._ident, "UNHOOK", t3);
      else {
        let i3 = false, r3 = this._active.length - 1, n2 = false;
        if (this._stack.paused && (r3 = this._stack.loopPosition - 1, i3 = e3, n2 = this._stack.fallThrough, this._stack.paused = false), !n2 && i3 === false) {
          for (; r3 >= 0 && (i3 = this._active[r3].unhook(t3), i3 !== true); r3--) if (i3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = r3, this._stack.fallThrough = false, i3;
          r3--;
        }
        for (; r3 >= 0; r3--) if (i3 = this._active[r3].unhook(false), i3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = r3, this._stack.fallThrough = true, i3;
      }
      this._active = Yi, this._ident = 0;
    }
  };
  var ji = new ci();
  ji.addParam(0);
  var Xi = class {
    constructor(t3) {
      this._handler = t3;
      this._data = "";
      this._params = ji;
      this._hitLimit = false;
    }
    hook(t3) {
      this._params = t3.length > 1 || t3.params[0] ? t3.clone() : ji, this._data = "", this._hitLimit = false;
    }
    put(t3, e3, i3) {
      this._hitLimit || (this._data += It2(t3, e3, i3), this._data.length > 1e7 && (this._data = "", this._hitLimit = true));
    }
    unhook(t3) {
      let e3 = false;
      if (this._hitLimit) e3 = false;
      else if (t3 && (e3 = this._handler(this._data, this._params), e3 instanceof Promise)) return e3.then((i3) => (this._params = ji, this._data = "", this._hitLimit = false, i3));
      return this._params = ji, this._data = "", this._hitLimit = false, e3;
    }
  };
  var Fs = class {
    constructor(t3) {
      this.table = new Uint8Array(t3);
    }
    setDefault(t3, e3) {
      this.table.fill(t3 << 4 | e3);
    }
    add(t3, e3, i3, r3) {
      this.table[e3 << 8 | t3] = i3 << 4 | r3;
    }
    addMany(t3, e3, i3, r3) {
      for (let n2 = 0; n2 < t3.length; n2++) this.table[e3 << 8 | t3[n2]] = i3 << 4 | r3;
    }
  };
  var ke2 = 160;
  var hc = (function() {
    let s17 = new Fs(4095), e3 = Array.apply(null, Array(256)).map((a7, u3) => u3), i3 = (a7, u3) => e3.slice(a7, u3), r3 = i3(32, 127), n2 = i3(0, 24);
    n2.push(25), n2.push.apply(n2, i3(28, 32));
    let o5 = i3(0, 14), l3;
    s17.setDefault(1, 0), s17.addMany(r3, 0, 2, 0);
    for (l3 in o5) s17.addMany([24, 26, 153, 154], l3, 3, 0), s17.addMany(i3(128, 144), l3, 3, 0), s17.addMany(i3(144, 152), l3, 3, 0), s17.add(156, l3, 0, 0), s17.add(27, l3, 11, 1), s17.add(157, l3, 4, 8), s17.addMany([152, 158, 159], l3, 0, 7), s17.add(155, l3, 11, 3), s17.add(144, l3, 11, 9);
    return s17.addMany(n2, 0, 3, 0), s17.addMany(n2, 1, 3, 1), s17.add(127, 1, 0, 1), s17.addMany(n2, 8, 0, 8), s17.addMany(n2, 3, 3, 3), s17.add(127, 3, 0, 3), s17.addMany(n2, 4, 3, 4), s17.add(127, 4, 0, 4), s17.addMany(n2, 6, 3, 6), s17.addMany(n2, 5, 3, 5), s17.add(127, 5, 0, 5), s17.addMany(n2, 2, 3, 2), s17.add(127, 2, 0, 2), s17.add(93, 1, 4, 8), s17.addMany(r3, 8, 5, 8), s17.add(127, 8, 5, 8), s17.addMany([156, 27, 24, 26, 7], 8, 6, 0), s17.addMany(i3(28, 32), 8, 0, 8), s17.addMany([88, 94, 95], 1, 0, 7), s17.addMany(r3, 7, 0, 7), s17.addMany(n2, 7, 0, 7), s17.add(156, 7, 0, 0), s17.add(127, 7, 0, 7), s17.add(91, 1, 11, 3), s17.addMany(i3(64, 127), 3, 7, 0), s17.addMany(i3(48, 60), 3, 8, 4), s17.addMany([60, 61, 62, 63], 3, 9, 4), s17.addMany(i3(48, 60), 4, 8, 4), s17.addMany(i3(64, 127), 4, 7, 0), s17.addMany([60, 61, 62, 63], 4, 0, 6), s17.addMany(i3(32, 64), 6, 0, 6), s17.add(127, 6, 0, 6), s17.addMany(i3(64, 127), 6, 0, 0), s17.addMany(i3(32, 48), 3, 9, 5), s17.addMany(i3(32, 48), 5, 9, 5), s17.addMany(i3(48, 64), 5, 0, 6), s17.addMany(i3(64, 127), 5, 7, 0), s17.addMany(i3(32, 48), 4, 9, 5), s17.addMany(i3(32, 48), 1, 9, 2), s17.addMany(i3(32, 48), 2, 9, 2), s17.addMany(i3(48, 127), 2, 10, 0), s17.addMany(i3(48, 80), 1, 10, 0), s17.addMany(i3(81, 88), 1, 10, 0), s17.addMany([89, 90, 92], 1, 10, 0), s17.addMany(i3(96, 127), 1, 10, 0), s17.add(80, 1, 11, 9), s17.addMany(n2, 9, 0, 9), s17.add(127, 9, 0, 9), s17.addMany(i3(28, 32), 9, 0, 9), s17.addMany(i3(32, 48), 9, 9, 12), s17.addMany(i3(48, 60), 9, 8, 10), s17.addMany([60, 61, 62, 63], 9, 9, 10), s17.addMany(n2, 11, 0, 11), s17.addMany(i3(32, 128), 11, 0, 11), s17.addMany(i3(28, 32), 11, 0, 11), s17.addMany(n2, 10, 0, 10), s17.add(127, 10, 0, 10), s17.addMany(i3(28, 32), 10, 0, 10), s17.addMany(i3(48, 60), 10, 8, 10), s17.addMany([60, 61, 62, 63], 10, 0, 11), s17.addMany(i3(32, 48), 10, 9, 12), s17.addMany(n2, 12, 0, 12), s17.add(127, 12, 0, 12), s17.addMany(i3(28, 32), 12, 0, 12), s17.addMany(i3(32, 48), 12, 9, 12), s17.addMany(i3(48, 64), 12, 0, 11), s17.addMany(i3(64, 127), 12, 12, 13), s17.addMany(i3(64, 127), 10, 12, 13), s17.addMany(i3(64, 127), 9, 12, 13), s17.addMany(n2, 13, 13, 13), s17.addMany(r3, 13, 13, 13), s17.add(127, 13, 0, 13), s17.addMany([27, 156, 24, 26], 13, 14, 0), s17.add(ke2, 0, 2, 0), s17.add(ke2, 8, 5, 8), s17.add(ke2, 6, 0, 6), s17.add(ke2, 11, 0, 11), s17.add(ke2, 13, 13, 13), s17;
  })();
  var bn2 = class extends D4 {
    constructor(e3 = hc) {
      super();
      this._transitions = e3;
      this._parseStack = { state: 0, handlers: [], handlerPos: 0, transition: 0, chunkPos: 0 };
      this.initialState = 0, this.currentState = this.initialState, this._params = new ci(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0, this._printHandlerFb = (i3, r3, n2) => {
      }, this._executeHandlerFb = (i3) => {
      }, this._csiHandlerFb = (i3, r3) => {
      }, this._escHandlerFb = (i3) => {
      }, this._errorHandlerFb = (i3) => i3, this._printHandler = this._printHandlerFb, this._executeHandlers = /* @__PURE__ */ Object.create(null), this._csiHandlers = /* @__PURE__ */ Object.create(null), this._escHandlers = /* @__PURE__ */ Object.create(null), this._register(C3(() => {
        this._csiHandlers = /* @__PURE__ */ Object.create(null), this._executeHandlers = /* @__PURE__ */ Object.create(null), this._escHandlers = /* @__PURE__ */ Object.create(null);
      })), this._oscParser = this._register(new mn2()), this._dcsParser = this._register(new _n2()), this._errorHandler = this._errorHandlerFb, this.registerEscHandler({ final: "\\" }, () => true);
    }
    _identifier(e3, i3 = [64, 126]) {
      let r3 = 0;
      if (e3.prefix) {
        if (e3.prefix.length > 1) throw new Error("only one byte as prefix supported");
        if (r3 = e3.prefix.charCodeAt(0), r3 && 60 > r3 || r3 > 63) throw new Error("prefix must be in range 0x3c .. 0x3f");
      }
      if (e3.intermediates) {
        if (e3.intermediates.length > 2) throw new Error("only two bytes as intermediates are supported");
        for (let o5 = 0; o5 < e3.intermediates.length; ++o5) {
          let l3 = e3.intermediates.charCodeAt(o5);
          if (32 > l3 || l3 > 47) throw new Error("intermediate must be in range 0x20 .. 0x2f");
          r3 <<= 8, r3 |= l3;
        }
      }
      if (e3.final.length !== 1) throw new Error("final must be a single byte");
      let n2 = e3.final.charCodeAt(0);
      if (i3[0] > n2 || n2 > i3[1]) throw new Error(`final must be in range ${i3[0]} .. ${i3[1]}`);
      return r3 <<= 8, r3 |= n2, r3;
    }
    identToString(e3) {
      let i3 = [];
      for (; e3; ) i3.push(String.fromCharCode(e3 & 255)), e3 >>= 8;
      return i3.reverse().join("");
    }
    setPrintHandler(e3) {
      this._printHandler = e3;
    }
    clearPrintHandler() {
      this._printHandler = this._printHandlerFb;
    }
    registerEscHandler(e3, i3) {
      let r3 = this._identifier(e3, [48, 126]);
      this._escHandlers[r3] === void 0 && (this._escHandlers[r3] = []);
      let n2 = this._escHandlers[r3];
      return n2.push(i3), { dispose: () => {
        let o5 = n2.indexOf(i3);
        o5 !== -1 && n2.splice(o5, 1);
      } };
    }
    clearEscHandler(e3) {
      this._escHandlers[this._identifier(e3, [48, 126])] && delete this._escHandlers[this._identifier(e3, [48, 126])];
    }
    setEscHandlerFallback(e3) {
      this._escHandlerFb = e3;
    }
    setExecuteHandler(e3, i3) {
      this._executeHandlers[e3.charCodeAt(0)] = i3;
    }
    clearExecuteHandler(e3) {
      this._executeHandlers[e3.charCodeAt(0)] && delete this._executeHandlers[e3.charCodeAt(0)];
    }
    setExecuteHandlerFallback(e3) {
      this._executeHandlerFb = e3;
    }
    registerCsiHandler(e3, i3) {
      let r3 = this._identifier(e3);
      this._csiHandlers[r3] === void 0 && (this._csiHandlers[r3] = []);
      let n2 = this._csiHandlers[r3];
      return n2.push(i3), { dispose: () => {
        let o5 = n2.indexOf(i3);
        o5 !== -1 && n2.splice(o5, 1);
      } };
    }
    clearCsiHandler(e3) {
      this._csiHandlers[this._identifier(e3)] && delete this._csiHandlers[this._identifier(e3)];
    }
    setCsiHandlerFallback(e3) {
      this._csiHandlerFb = e3;
    }
    registerDcsHandler(e3, i3) {
      return this._dcsParser.registerHandler(this._identifier(e3), i3);
    }
    clearDcsHandler(e3) {
      this._dcsParser.clearHandler(this._identifier(e3));
    }
    setDcsHandlerFallback(e3) {
      this._dcsParser.setHandlerFallback(e3);
    }
    registerOscHandler(e3, i3) {
      return this._oscParser.registerHandler(e3, i3);
    }
    clearOscHandler(e3) {
      this._oscParser.clearHandler(e3);
    }
    setOscHandlerFallback(e3) {
      this._oscParser.setHandlerFallback(e3);
    }
    setErrorHandler(e3) {
      this._errorHandler = e3;
    }
    clearErrorHandler() {
      this._errorHandler = this._errorHandlerFb;
    }
    reset() {
      this.currentState = this.initialState, this._oscParser.reset(), this._dcsParser.reset(), this._params.reset(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0, this._parseStack.state !== 0 && (this._parseStack.state = 2, this._parseStack.handlers = []);
    }
    _preserveStack(e3, i3, r3, n2, o5) {
      this._parseStack.state = e3, this._parseStack.handlers = i3, this._parseStack.handlerPos = r3, this._parseStack.transition = n2, this._parseStack.chunkPos = o5;
    }
    parse(e3, i3, r3) {
      let n2 = 0, o5 = 0, l3 = 0, a7;
      if (this._parseStack.state) if (this._parseStack.state === 2) this._parseStack.state = 0, l3 = this._parseStack.chunkPos + 1;
      else {
        if (r3 === void 0 || this._parseStack.state === 1) throw this._parseStack.state = 1, new Error("improper continuation due to previous async handler, giving up parsing");
        let u3 = this._parseStack.handlers, h4 = this._parseStack.handlerPos - 1;
        switch (this._parseStack.state) {
          case 3:
            if (r3 === false && h4 > -1) {
              for (; h4 >= 0 && (a7 = u3[h4](this._params), a7 !== true); h4--) if (a7 instanceof Promise) return this._parseStack.handlerPos = h4, a7;
            }
            this._parseStack.handlers = [];
            break;
          case 4:
            if (r3 === false && h4 > -1) {
              for (; h4 >= 0 && (a7 = u3[h4](), a7 !== true); h4--) if (a7 instanceof Promise) return this._parseStack.handlerPos = h4, a7;
            }
            this._parseStack.handlers = [];
            break;
          case 6:
            if (n2 = e3[this._parseStack.chunkPos], a7 = this._dcsParser.unhook(n2 !== 24 && n2 !== 26, r3), a7) return a7;
            n2 === 27 && (this._parseStack.transition |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0;
            break;
          case 5:
            if (n2 = e3[this._parseStack.chunkPos], a7 = this._oscParser.end(n2 !== 24 && n2 !== 26, r3), a7) return a7;
            n2 === 27 && (this._parseStack.transition |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0;
            break;
        }
        this._parseStack.state = 0, l3 = this._parseStack.chunkPos + 1, this.precedingJoinState = 0, this.currentState = this._parseStack.transition & 15;
      }
      for (let u3 = l3; u3 < i3; ++u3) {
        switch (n2 = e3[u3], o5 = this._transitions.table[this.currentState << 8 | (n2 < 160 ? n2 : ke2)], o5 >> 4) {
          case 2:
            for (let m3 = u3 + 1; ; ++m3) {
              if (m3 >= i3 || (n2 = e3[m3]) < 32 || n2 > 126 && n2 < ke2) {
                this._printHandler(e3, u3, m3), u3 = m3 - 1;
                break;
              }
              if (++m3 >= i3 || (n2 = e3[m3]) < 32 || n2 > 126 && n2 < ke2) {
                this._printHandler(e3, u3, m3), u3 = m3 - 1;
                break;
              }
              if (++m3 >= i3 || (n2 = e3[m3]) < 32 || n2 > 126 && n2 < ke2) {
                this._printHandler(e3, u3, m3), u3 = m3 - 1;
                break;
              }
              if (++m3 >= i3 || (n2 = e3[m3]) < 32 || n2 > 126 && n2 < ke2) {
                this._printHandler(e3, u3, m3), u3 = m3 - 1;
                break;
              }
            }
            break;
          case 3:
            this._executeHandlers[n2] ? this._executeHandlers[n2]() : this._executeHandlerFb(n2), this.precedingJoinState = 0;
            break;
          case 0:
            break;
          case 1:
            if (this._errorHandler({ position: u3, code: n2, currentState: this.currentState, collect: this._collect, params: this._params, abort: false }).abort) return;
            break;
          case 7:
            let c3 = this._csiHandlers[this._collect << 8 | n2], d2 = c3 ? c3.length - 1 : -1;
            for (; d2 >= 0 && (a7 = c3[d2](this._params), a7 !== true); d2--) if (a7 instanceof Promise) return this._preserveStack(3, c3, d2, o5, u3), a7;
            d2 < 0 && this._csiHandlerFb(this._collect << 8 | n2, this._params), this.precedingJoinState = 0;
            break;
          case 8:
            do
              switch (n2) {
                case 59:
                  this._params.addParam(0);
                  break;
                case 58:
                  this._params.addSubParam(-1);
                  break;
                default:
                  this._params.addDigit(n2 - 48);
              }
            while (++u3 < i3 && (n2 = e3[u3]) > 47 && n2 < 60);
            u3--;
            break;
          case 9:
            this._collect <<= 8, this._collect |= n2;
            break;
          case 10:
            let _5 = this._escHandlers[this._collect << 8 | n2], p3 = _5 ? _5.length - 1 : -1;
            for (; p3 >= 0 && (a7 = _5[p3](), a7 !== true); p3--) if (a7 instanceof Promise) return this._preserveStack(4, _5, p3, o5, u3), a7;
            p3 < 0 && this._escHandlerFb(this._collect << 8 | n2), this.precedingJoinState = 0;
            break;
          case 11:
            this._params.reset(), this._params.addParam(0), this._collect = 0;
            break;
          case 12:
            this._dcsParser.hook(this._collect << 8 | n2, this._params);
            break;
          case 13:
            for (let m3 = u3 + 1; ; ++m3) if (m3 >= i3 || (n2 = e3[m3]) === 24 || n2 === 26 || n2 === 27 || n2 > 127 && n2 < ke2) {
              this._dcsParser.put(e3, u3, m3), u3 = m3 - 1;
              break;
            }
            break;
          case 14:
            if (a7 = this._dcsParser.unhook(n2 !== 24 && n2 !== 26), a7) return this._preserveStack(6, [], 0, o5, u3), a7;
            n2 === 27 && (o5 |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0;
            break;
          case 4:
            this._oscParser.start();
            break;
          case 5:
            for (let m3 = u3 + 1; ; m3++) if (m3 >= i3 || (n2 = e3[m3]) < 32 || n2 > 127 && n2 < ke2) {
              this._oscParser.put(e3, u3, m3), u3 = m3 - 1;
              break;
            }
            break;
          case 6:
            if (a7 = this._oscParser.end(n2 !== 24 && n2 !== 26), a7) return this._preserveStack(5, [], 0, o5, u3), a7;
            n2 === 27 && (o5 |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0;
            break;
        }
        this.currentState = o5 & 15;
      }
    }
  };
  var dc = /^([\da-f])\/([\da-f])\/([\da-f])$|^([\da-f]{2})\/([\da-f]{2})\/([\da-f]{2})$|^([\da-f]{3})\/([\da-f]{3})\/([\da-f]{3})$|^([\da-f]{4})\/([\da-f]{4})\/([\da-f]{4})$/;
  var fc = /^[\da-f]+$/;
  function Ws(s17) {
    if (!s17) return;
    let t3 = s17.toLowerCase();
    if (t3.indexOf("rgb:") === 0) {
      t3 = t3.slice(4);
      let e3 = dc.exec(t3);
      if (e3) {
        let i3 = e3[1] ? 15 : e3[4] ? 255 : e3[7] ? 4095 : 65535;
        return [Math.round(parseInt(e3[1] || e3[4] || e3[7] || e3[10], 16) / i3 * 255), Math.round(parseInt(e3[2] || e3[5] || e3[8] || e3[11], 16) / i3 * 255), Math.round(parseInt(e3[3] || e3[6] || e3[9] || e3[12], 16) / i3 * 255)];
      }
    } else if (t3.indexOf("#") === 0 && (t3 = t3.slice(1), fc.exec(t3) && [3, 6, 9, 12].includes(t3.length))) {
      let e3 = t3.length / 3, i3 = [0, 0, 0];
      for (let r3 = 0; r3 < 3; ++r3) {
        let n2 = parseInt(t3.slice(e3 * r3, e3 * r3 + e3), 16);
        i3[r3] = e3 === 1 ? n2 << 4 : e3 === 2 ? n2 : e3 === 3 ? n2 >> 4 : n2 >> 8;
      }
      return i3;
    }
  }
  function Hs(s17, t3) {
    let e3 = s17.toString(16), i3 = e3.length < 2 ? "0" + e3 : e3;
    switch (t3) {
      case 4:
        return e3[0];
      case 8:
        return i3;
      case 12:
        return (i3 + i3).slice(0, 3);
      default:
        return i3 + i3;
    }
  }
  function ml(s17, t3 = 16) {
    let [e3, i3, r3] = s17;
    return `rgb:${Hs(e3, t3)}/${Hs(i3, t3)}/${Hs(r3, t3)}`;
  }
  var mc = { "(": 0, ")": 1, "*": 2, "+": 3, "-": 1, ".": 2 };
  var ut2 = 131072;
  var _l = 10;
  function bl(s17, t3) {
    if (s17 > 24) return t3.setWinLines || false;
    switch (s17) {
      case 1:
        return !!t3.restoreWin;
      case 2:
        return !!t3.minimizeWin;
      case 3:
        return !!t3.setWinPosition;
      case 4:
        return !!t3.setWinSizePixels;
      case 5:
        return !!t3.raiseWin;
      case 6:
        return !!t3.lowerWin;
      case 7:
        return !!t3.refreshWin;
      case 8:
        return !!t3.setWinSizeChars;
      case 9:
        return !!t3.maximizeWin;
      case 10:
        return !!t3.fullscreenWin;
      case 11:
        return !!t3.getWinState;
      case 13:
        return !!t3.getWinPosition;
      case 14:
        return !!t3.getWinSizePixels;
      case 15:
        return !!t3.getScreenSizePixels;
      case 16:
        return !!t3.getCellSizePixels;
      case 18:
        return !!t3.getWinSizeChars;
      case 19:
        return !!t3.getScreenSizeChars;
      case 20:
        return !!t3.getIconTitle;
      case 21:
        return !!t3.getWinTitle;
      case 22:
        return !!t3.pushTitle;
      case 23:
        return !!t3.popTitle;
      case 24:
        return !!t3.setWinLines;
    }
    return false;
  }
  var vl = 5e3;
  var gl = 0;
  var vn2 = class extends D4 {
    constructor(e3, i3, r3, n2, o5, l3, a7, u3, h4 = new bn2()) {
      super();
      this._bufferService = e3;
      this._charsetService = i3;
      this._coreService = r3;
      this._logService = n2;
      this._optionsService = o5;
      this._oscLinkService = l3;
      this._coreMouseService = a7;
      this._unicodeService = u3;
      this._parser = h4;
      this._parseBuffer = new Uint32Array(4096);
      this._stringDecoder = new er2();
      this._utf8Decoder = new tr2();
      this._windowTitle = "";
      this._iconName = "";
      this._windowTitleStack = [];
      this._iconNameStack = [];
      this._curAttrData = X.clone();
      this._eraseAttrDataInternal = X.clone();
      this._onRequestBell = this._register(new v3());
      this.onRequestBell = this._onRequestBell.event;
      this._onRequestRefreshRows = this._register(new v3());
      this.onRequestRefreshRows = this._onRequestRefreshRows.event;
      this._onRequestReset = this._register(new v3());
      this.onRequestReset = this._onRequestReset.event;
      this._onRequestSendFocus = this._register(new v3());
      this.onRequestSendFocus = this._onRequestSendFocus.event;
      this._onRequestSyncScrollBar = this._register(new v3());
      this.onRequestSyncScrollBar = this._onRequestSyncScrollBar.event;
      this._onRequestWindowsOptionsReport = this._register(new v3());
      this.onRequestWindowsOptionsReport = this._onRequestWindowsOptionsReport.event;
      this._onA11yChar = this._register(new v3());
      this.onA11yChar = this._onA11yChar.event;
      this._onA11yTab = this._register(new v3());
      this.onA11yTab = this._onA11yTab.event;
      this._onCursorMove = this._register(new v3());
      this.onCursorMove = this._onCursorMove.event;
      this._onLineFeed = this._register(new v3());
      this.onLineFeed = this._onLineFeed.event;
      this._onScroll = this._register(new v3());
      this.onScroll = this._onScroll.event;
      this._onTitleChange = this._register(new v3());
      this.onTitleChange = this._onTitleChange.event;
      this._onColor = this._register(new v3());
      this.onColor = this._onColor.event;
      this._parseStack = { paused: false, cursorStartX: 0, cursorStartY: 0, decodedLength: 0, position: 0 };
      this._specialColors = [256, 257, 258];
      this._register(this._parser), this._dirtyRowTracker = new Zi(this._bufferService), this._activeBuffer = this._bufferService.buffer, this._register(this._bufferService.buffers.onBufferActivate((c3) => this._activeBuffer = c3.activeBuffer)), this._parser.setCsiHandlerFallback((c3, d2) => {
        this._logService.debug("Unknown CSI code: ", { identifier: this._parser.identToString(c3), params: d2.toArray() });
      }), this._parser.setEscHandlerFallback((c3) => {
        this._logService.debug("Unknown ESC code: ", { identifier: this._parser.identToString(c3) });
      }), this._parser.setExecuteHandlerFallback((c3) => {
        this._logService.debug("Unknown EXECUTE code: ", { code: c3 });
      }), this._parser.setOscHandlerFallback((c3, d2, _5) => {
        this._logService.debug("Unknown OSC code: ", { identifier: c3, action: d2, data: _5 });
      }), this._parser.setDcsHandlerFallback((c3, d2, _5) => {
        d2 === "HOOK" && (_5 = _5.toArray()), this._logService.debug("Unknown DCS code: ", { identifier: this._parser.identToString(c3), action: d2, payload: _5 });
      }), this._parser.setPrintHandler((c3, d2, _5) => this.print(c3, d2, _5)), this._parser.registerCsiHandler({ final: "@" }, (c3) => this.insertChars(c3)), this._parser.registerCsiHandler({ intermediates: " ", final: "@" }, (c3) => this.scrollLeft(c3)), this._parser.registerCsiHandler({ final: "A" }, (c3) => this.cursorUp(c3)), this._parser.registerCsiHandler({ intermediates: " ", final: "A" }, (c3) => this.scrollRight(c3)), this._parser.registerCsiHandler({ final: "B" }, (c3) => this.cursorDown(c3)), this._parser.registerCsiHandler({ final: "C" }, (c3) => this.cursorForward(c3)), this._parser.registerCsiHandler({ final: "D" }, (c3) => this.cursorBackward(c3)), this._parser.registerCsiHandler({ final: "E" }, (c3) => this.cursorNextLine(c3)), this._parser.registerCsiHandler({ final: "F" }, (c3) => this.cursorPrecedingLine(c3)), this._parser.registerCsiHandler({ final: "G" }, (c3) => this.cursorCharAbsolute(c3)), this._parser.registerCsiHandler({ final: "H" }, (c3) => this.cursorPosition(c3)), this._parser.registerCsiHandler({ final: "I" }, (c3) => this.cursorForwardTab(c3)), this._parser.registerCsiHandler({ final: "J" }, (c3) => this.eraseInDisplay(c3, false)), this._parser.registerCsiHandler({ prefix: "?", final: "J" }, (c3) => this.eraseInDisplay(c3, true)), this._parser.registerCsiHandler({ final: "K" }, (c3) => this.eraseInLine(c3, false)), this._parser.registerCsiHandler({ prefix: "?", final: "K" }, (c3) => this.eraseInLine(c3, true)), this._parser.registerCsiHandler({ final: "L" }, (c3) => this.insertLines(c3)), this._parser.registerCsiHandler({ final: "M" }, (c3) => this.deleteLines(c3)), this._parser.registerCsiHandler({ final: "P" }, (c3) => this.deleteChars(c3)), this._parser.registerCsiHandler({ final: "S" }, (c3) => this.scrollUp(c3)), this._parser.registerCsiHandler({ final: "T" }, (c3) => this.scrollDown(c3)), this._parser.registerCsiHandler({ final: "X" }, (c3) => this.eraseChars(c3)), this._parser.registerCsiHandler({ final: "Z" }, (c3) => this.cursorBackwardTab(c3)), this._parser.registerCsiHandler({ final: "`" }, (c3) => this.charPosAbsolute(c3)), this._parser.registerCsiHandler({ final: "a" }, (c3) => this.hPositionRelative(c3)), this._parser.registerCsiHandler({ final: "b" }, (c3) => this.repeatPrecedingCharacter(c3)), this._parser.registerCsiHandler({ final: "c" }, (c3) => this.sendDeviceAttributesPrimary(c3)), this._parser.registerCsiHandler({ prefix: ">", final: "c" }, (c3) => this.sendDeviceAttributesSecondary(c3)), this._parser.registerCsiHandler({ final: "d" }, (c3) => this.linePosAbsolute(c3)), this._parser.registerCsiHandler({ final: "e" }, (c3) => this.vPositionRelative(c3)), this._parser.registerCsiHandler({ final: "f" }, (c3) => this.hVPosition(c3)), this._parser.registerCsiHandler({ final: "g" }, (c3) => this.tabClear(c3)), this._parser.registerCsiHandler({ final: "h" }, (c3) => this.setMode(c3)), this._parser.registerCsiHandler({ prefix: "?", final: "h" }, (c3) => this.setModePrivate(c3)), this._parser.registerCsiHandler({ final: "l" }, (c3) => this.resetMode(c3)), this._parser.registerCsiHandler({ prefix: "?", final: "l" }, (c3) => this.resetModePrivate(c3)), this._parser.registerCsiHandler({ final: "m" }, (c3) => this.charAttributes(c3)), this._parser.registerCsiHandler({ final: "n" }, (c3) => this.deviceStatus(c3)), this._parser.registerCsiHandler({ prefix: "?", final: "n" }, (c3) => this.deviceStatusPrivate(c3)), this._parser.registerCsiHandler({ intermediates: "!", final: "p" }, (c3) => this.softReset(c3)), this._parser.registerCsiHandler({ intermediates: " ", final: "q" }, (c3) => this.setCursorStyle(c3)), this._parser.registerCsiHandler({ final: "r" }, (c3) => this.setScrollRegion(c3)), this._parser.registerCsiHandler({ final: "s" }, (c3) => this.saveCursor(c3)), this._parser.registerCsiHandler({ final: "t" }, (c3) => this.windowOptions(c3)), this._parser.registerCsiHandler({ final: "u" }, (c3) => this.restoreCursor(c3)), this._parser.registerCsiHandler({ intermediates: "'", final: "}" }, (c3) => this.insertColumns(c3)), this._parser.registerCsiHandler({ intermediates: "'", final: "~" }, (c3) => this.deleteColumns(c3)), this._parser.registerCsiHandler({ intermediates: '"', final: "q" }, (c3) => this.selectProtected(c3)), this._parser.registerCsiHandler({ intermediates: "$", final: "p" }, (c3) => this.requestMode(c3, true)), this._parser.registerCsiHandler({ prefix: "?", intermediates: "$", final: "p" }, (c3) => this.requestMode(c3, false)), this._parser.setExecuteHandler(b.BEL, () => this.bell()), this._parser.setExecuteHandler(b.LF, () => this.lineFeed()), this._parser.setExecuteHandler(b.VT, () => this.lineFeed()), this._parser.setExecuteHandler(b.FF, () => this.lineFeed()), this._parser.setExecuteHandler(b.CR, () => this.carriageReturn()), this._parser.setExecuteHandler(b.BS, () => this.backspace()), this._parser.setExecuteHandler(b.HT, () => this.tab()), this._parser.setExecuteHandler(b.SO, () => this.shiftOut()), this._parser.setExecuteHandler(b.SI, () => this.shiftIn()), this._parser.setExecuteHandler(Ai.IND, () => this.index()), this._parser.setExecuteHandler(Ai.NEL, () => this.nextLine()), this._parser.setExecuteHandler(Ai.HTS, () => this.tabSet()), this._parser.registerOscHandler(0, new pe((c3) => (this.setTitle(c3), this.setIconName(c3), true))), this._parser.registerOscHandler(1, new pe((c3) => this.setIconName(c3))), this._parser.registerOscHandler(2, new pe((c3) => this.setTitle(c3))), this._parser.registerOscHandler(4, new pe((c3) => this.setOrReportIndexedColor(c3))), this._parser.registerOscHandler(8, new pe((c3) => this.setHyperlink(c3))), this._parser.registerOscHandler(10, new pe((c3) => this.setOrReportFgColor(c3))), this._parser.registerOscHandler(11, new pe((c3) => this.setOrReportBgColor(c3))), this._parser.registerOscHandler(12, new pe((c3) => this.setOrReportCursorColor(c3))), this._parser.registerOscHandler(104, new pe((c3) => this.restoreIndexedColor(c3))), this._parser.registerOscHandler(110, new pe((c3) => this.restoreFgColor(c3))), this._parser.registerOscHandler(111, new pe((c3) => this.restoreBgColor(c3))), this._parser.registerOscHandler(112, new pe((c3) => this.restoreCursorColor(c3))), this._parser.registerEscHandler({ final: "7" }, () => this.saveCursor()), this._parser.registerEscHandler({ final: "8" }, () => this.restoreCursor()), this._parser.registerEscHandler({ final: "D" }, () => this.index()), this._parser.registerEscHandler({ final: "E" }, () => this.nextLine()), this._parser.registerEscHandler({ final: "H" }, () => this.tabSet()), this._parser.registerEscHandler({ final: "M" }, () => this.reverseIndex()), this._parser.registerEscHandler({ final: "=" }, () => this.keypadApplicationMode()), this._parser.registerEscHandler({ final: ">" }, () => this.keypadNumericMode()), this._parser.registerEscHandler({ final: "c" }, () => this.fullReset()), this._parser.registerEscHandler({ final: "n" }, () => this.setgLevel(2)), this._parser.registerEscHandler({ final: "o" }, () => this.setgLevel(3)), this._parser.registerEscHandler({ final: "|" }, () => this.setgLevel(3)), this._parser.registerEscHandler({ final: "}" }, () => this.setgLevel(2)), this._parser.registerEscHandler({ final: "~" }, () => this.setgLevel(1)), this._parser.registerEscHandler({ intermediates: "%", final: "@" }, () => this.selectDefaultCharset()), this._parser.registerEscHandler({ intermediates: "%", final: "G" }, () => this.selectDefaultCharset());
      for (let c3 in ne2) this._parser.registerEscHandler({ intermediates: "(", final: c3 }, () => this.selectCharset("(" + c3)), this._parser.registerEscHandler({ intermediates: ")", final: c3 }, () => this.selectCharset(")" + c3)), this._parser.registerEscHandler({ intermediates: "*", final: c3 }, () => this.selectCharset("*" + c3)), this._parser.registerEscHandler({ intermediates: "+", final: c3 }, () => this.selectCharset("+" + c3)), this._parser.registerEscHandler({ intermediates: "-", final: c3 }, () => this.selectCharset("-" + c3)), this._parser.registerEscHandler({ intermediates: ".", final: c3 }, () => this.selectCharset("." + c3)), this._parser.registerEscHandler({ intermediates: "/", final: c3 }, () => this.selectCharset("/" + c3));
      this._parser.registerEscHandler({ intermediates: "#", final: "8" }, () => this.screenAlignmentPattern()), this._parser.setErrorHandler((c3) => (this._logService.error("Parsing error: ", c3), c3)), this._parser.registerDcsHandler({ intermediates: "$", final: "q" }, new Xi((c3, d2) => this.requestStatusString(c3, d2)));
    }
    getAttrData() {
      return this._curAttrData;
    }
    _preserveStack(e3, i3, r3, n2) {
      this._parseStack.paused = true, this._parseStack.cursorStartX = e3, this._parseStack.cursorStartY = i3, this._parseStack.decodedLength = r3, this._parseStack.position = n2;
    }
    _logSlowResolvingAsync(e3) {
      this._logService.logLevel <= 3 && Promise.race([e3, new Promise((i3, r3) => setTimeout(() => r3("#SLOW_TIMEOUT"), vl))]).catch((i3) => {
        if (i3 !== "#SLOW_TIMEOUT") throw i3;
        console.warn(`async parser handler taking longer than ${vl} ms`);
      });
    }
    _getCurrentLinkId() {
      return this._curAttrData.extended.urlId;
    }
    parse(e3, i3) {
      let r3, n2 = this._activeBuffer.x, o5 = this._activeBuffer.y, l3 = 0, a7 = this._parseStack.paused;
      if (a7) {
        if (r3 = this._parser.parse(this._parseBuffer, this._parseStack.decodedLength, i3)) return this._logSlowResolvingAsync(r3), r3;
        n2 = this._parseStack.cursorStartX, o5 = this._parseStack.cursorStartY, this._parseStack.paused = false, e3.length > ut2 && (l3 = this._parseStack.position + ut2);
      }
      if (this._logService.logLevel <= 1 && this._logService.debug(`parsing data ${typeof e3 == "string" ? ` "${e3}"` : ` "${Array.prototype.map.call(e3, (c3) => String.fromCharCode(c3)).join("")}"`}`), this._logService.logLevel === 0 && this._logService.trace("parsing data (codes)", typeof e3 == "string" ? e3.split("").map((c3) => c3.charCodeAt(0)) : e3), this._parseBuffer.length < e3.length && this._parseBuffer.length < ut2 && (this._parseBuffer = new Uint32Array(Math.min(e3.length, ut2))), a7 || this._dirtyRowTracker.clearRange(), e3.length > ut2) for (let c3 = l3; c3 < e3.length; c3 += ut2) {
        let d2 = c3 + ut2 < e3.length ? c3 + ut2 : e3.length, _5 = typeof e3 == "string" ? this._stringDecoder.decode(e3.substring(c3, d2), this._parseBuffer) : this._utf8Decoder.decode(e3.subarray(c3, d2), this._parseBuffer);
        if (r3 = this._parser.parse(this._parseBuffer, _5)) return this._preserveStack(n2, o5, _5, c3), this._logSlowResolvingAsync(r3), r3;
      }
      else if (!a7) {
        let c3 = typeof e3 == "string" ? this._stringDecoder.decode(e3, this._parseBuffer) : this._utf8Decoder.decode(e3, this._parseBuffer);
        if (r3 = this._parser.parse(this._parseBuffer, c3)) return this._preserveStack(n2, o5, c3, 0), this._logSlowResolvingAsync(r3), r3;
      }
      (this._activeBuffer.x !== n2 || this._activeBuffer.y !== o5) && this._onCursorMove.fire();
      let u3 = this._dirtyRowTracker.end + (this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp), h4 = this._dirtyRowTracker.start + (this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp);
      h4 < this._bufferService.rows && this._onRequestRefreshRows.fire({ start: Math.min(h4, this._bufferService.rows - 1), end: Math.min(u3, this._bufferService.rows - 1) });
    }
    print(e3, i3, r3) {
      let n2, o5, l3 = this._charsetService.charset, a7 = this._optionsService.rawOptions.screenReaderMode, u3 = this._bufferService.cols, h4 = this._coreService.decPrivateModes.wraparound, c3 = this._coreService.modes.insertMode, d2 = this._curAttrData, _5 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
      this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._activeBuffer.x && r3 - i3 > 0 && _5.getWidth(this._activeBuffer.x - 1) === 2 && _5.setCellFromCodepoint(this._activeBuffer.x - 1, 0, 1, d2);
      let p3 = this._parser.precedingJoinState;
      for (let m3 = i3; m3 < r3; ++m3) {
        if (n2 = e3[m3], n2 < 127 && l3) {
          let O4 = l3[String.fromCharCode(n2)];
          O4 && (n2 = O4.charCodeAt(0));
        }
        let f4 = this._unicodeService.charProperties(n2, p3);
        o5 = Ae2.extractWidth(f4);
        let A3 = Ae2.extractShouldJoin(f4), R = A3 ? Ae2.extractWidth(p3) : 0;
        if (p3 = f4, a7 && this._onA11yChar.fire(Ce(n2)), this._getCurrentLinkId() && this._oscLinkService.addLineToLink(this._getCurrentLinkId(), this._activeBuffer.ybase + this._activeBuffer.y), this._activeBuffer.x + o5 - R > u3) {
          if (h4) {
            let O4 = _5, I2 = this._activeBuffer.x - R;
            for (this._activeBuffer.x = R, this._activeBuffer.y++, this._activeBuffer.y === this._activeBuffer.scrollBottom + 1 ? (this._activeBuffer.y--, this._bufferService.scroll(this._eraseAttrData(), true)) : (this._activeBuffer.y >= this._bufferService.rows && (this._activeBuffer.y = this._bufferService.rows - 1), this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).isWrapped = true), _5 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y), R > 0 && _5 instanceof Ze && _5.copyCellsFrom(O4, I2, 0, R, false); I2 < u3; ) O4.setCellFromCodepoint(I2++, 0, 1, d2);
          } else if (this._activeBuffer.x = u3 - 1, o5 === 2) continue;
        }
        if (A3 && this._activeBuffer.x) {
          let O4 = _5.getWidth(this._activeBuffer.x - 1) ? 1 : 2;
          _5.addCodepointToCell(this._activeBuffer.x - O4, n2, o5);
          for (let I2 = o5 - R; --I2 >= 0; ) _5.setCellFromCodepoint(this._activeBuffer.x++, 0, 0, d2);
          continue;
        }
        if (c3 && (_5.insertCells(this._activeBuffer.x, o5 - R, this._activeBuffer.getNullCell(d2)), _5.getWidth(u3 - 1) === 2 && _5.setCellFromCodepoint(u3 - 1, 0, 1, d2)), _5.setCellFromCodepoint(this._activeBuffer.x++, n2, o5, d2), o5 > 0) for (; --o5; ) _5.setCellFromCodepoint(this._activeBuffer.x++, 0, 0, d2);
      }
      this._parser.precedingJoinState = p3, this._activeBuffer.x < u3 && r3 - i3 > 0 && _5.getWidth(this._activeBuffer.x) === 0 && !_5.hasContent(this._activeBuffer.x) && _5.setCellFromCodepoint(this._activeBuffer.x, 0, 1, d2), this._dirtyRowTracker.markDirty(this._activeBuffer.y);
    }
    registerCsiHandler(e3, i3) {
      return e3.final === "t" && !e3.prefix && !e3.intermediates ? this._parser.registerCsiHandler(e3, (r3) => bl(r3.params[0], this._optionsService.rawOptions.windowOptions) ? i3(r3) : true) : this._parser.registerCsiHandler(e3, i3);
    }
    registerDcsHandler(e3, i3) {
      return this._parser.registerDcsHandler(e3, new Xi(i3));
    }
    registerEscHandler(e3, i3) {
      return this._parser.registerEscHandler(e3, i3);
    }
    registerOscHandler(e3, i3) {
      return this._parser.registerOscHandler(e3, new pe(i3));
    }
    bell() {
      return this._onRequestBell.fire(), true;
    }
    lineFeed() {
      return this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._optionsService.rawOptions.convertEol && (this._activeBuffer.x = 0), this._activeBuffer.y++, this._activeBuffer.y === this._activeBuffer.scrollBottom + 1 ? (this._activeBuffer.y--, this._bufferService.scroll(this._eraseAttrData())) : this._activeBuffer.y >= this._bufferService.rows ? this._activeBuffer.y = this._bufferService.rows - 1 : this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).isWrapped = false, this._activeBuffer.x >= this._bufferService.cols && this._activeBuffer.x--, this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._onLineFeed.fire(), true;
    }
    carriageReturn() {
      return this._activeBuffer.x = 0, true;
    }
    backspace() {
      if (!this._coreService.decPrivateModes.reverseWraparound) return this._restrictCursor(), this._activeBuffer.x > 0 && this._activeBuffer.x--, true;
      if (this._restrictCursor(this._bufferService.cols), this._activeBuffer.x > 0) this._activeBuffer.x--;
      else if (this._activeBuffer.x === 0 && this._activeBuffer.y > this._activeBuffer.scrollTop && this._activeBuffer.y <= this._activeBuffer.scrollBottom && this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y)?.isWrapped) {
        this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).isWrapped = false, this._activeBuffer.y--, this._activeBuffer.x = this._bufferService.cols - 1;
        let e3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
        e3.hasWidth(this._activeBuffer.x) && !e3.hasContent(this._activeBuffer.x) && this._activeBuffer.x--;
      }
      return this._restrictCursor(), true;
    }
    tab() {
      if (this._activeBuffer.x >= this._bufferService.cols) return true;
      let e3 = this._activeBuffer.x;
      return this._activeBuffer.x = this._activeBuffer.nextStop(), this._optionsService.rawOptions.screenReaderMode && this._onA11yTab.fire(this._activeBuffer.x - e3), true;
    }
    shiftOut() {
      return this._charsetService.setgLevel(1), true;
    }
    shiftIn() {
      return this._charsetService.setgLevel(0), true;
    }
    _restrictCursor(e3 = this._bufferService.cols - 1) {
      this._activeBuffer.x = Math.min(e3, Math.max(0, this._activeBuffer.x)), this._activeBuffer.y = this._coreService.decPrivateModes.origin ? Math.min(this._activeBuffer.scrollBottom, Math.max(this._activeBuffer.scrollTop, this._activeBuffer.y)) : Math.min(this._bufferService.rows - 1, Math.max(0, this._activeBuffer.y)), this._dirtyRowTracker.markDirty(this._activeBuffer.y);
    }
    _setCursor(e3, i3) {
      this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._coreService.decPrivateModes.origin ? (this._activeBuffer.x = e3, this._activeBuffer.y = this._activeBuffer.scrollTop + i3) : (this._activeBuffer.x = e3, this._activeBuffer.y = i3), this._restrictCursor(), this._dirtyRowTracker.markDirty(this._activeBuffer.y);
    }
    _moveCursor(e3, i3) {
      this._restrictCursor(), this._setCursor(this._activeBuffer.x + e3, this._activeBuffer.y + i3);
    }
    cursorUp(e3) {
      let i3 = this._activeBuffer.y - this._activeBuffer.scrollTop;
      return i3 >= 0 ? this._moveCursor(0, -Math.min(i3, e3.params[0] || 1)) : this._moveCursor(0, -(e3.params[0] || 1)), true;
    }
    cursorDown(e3) {
      let i3 = this._activeBuffer.scrollBottom - this._activeBuffer.y;
      return i3 >= 0 ? this._moveCursor(0, Math.min(i3, e3.params[0] || 1)) : this._moveCursor(0, e3.params[0] || 1), true;
    }
    cursorForward(e3) {
      return this._moveCursor(e3.params[0] || 1, 0), true;
    }
    cursorBackward(e3) {
      return this._moveCursor(-(e3.params[0] || 1), 0), true;
    }
    cursorNextLine(e3) {
      return this.cursorDown(e3), this._activeBuffer.x = 0, true;
    }
    cursorPrecedingLine(e3) {
      return this.cursorUp(e3), this._activeBuffer.x = 0, true;
    }
    cursorCharAbsolute(e3) {
      return this._setCursor((e3.params[0] || 1) - 1, this._activeBuffer.y), true;
    }
    cursorPosition(e3) {
      return this._setCursor(e3.length >= 2 ? (e3.params[1] || 1) - 1 : 0, (e3.params[0] || 1) - 1), true;
    }
    charPosAbsolute(e3) {
      return this._setCursor((e3.params[0] || 1) - 1, this._activeBuffer.y), true;
    }
    hPositionRelative(e3) {
      return this._moveCursor(e3.params[0] || 1, 0), true;
    }
    linePosAbsolute(e3) {
      return this._setCursor(this._activeBuffer.x, (e3.params[0] || 1) - 1), true;
    }
    vPositionRelative(e3) {
      return this._moveCursor(0, e3.params[0] || 1), true;
    }
    hVPosition(e3) {
      return this.cursorPosition(e3), true;
    }
    tabClear(e3) {
      let i3 = e3.params[0];
      return i3 === 0 ? delete this._activeBuffer.tabs[this._activeBuffer.x] : i3 === 3 && (this._activeBuffer.tabs = {}), true;
    }
    cursorForwardTab(e3) {
      if (this._activeBuffer.x >= this._bufferService.cols) return true;
      let i3 = e3.params[0] || 1;
      for (; i3--; ) this._activeBuffer.x = this._activeBuffer.nextStop();
      return true;
    }
    cursorBackwardTab(e3) {
      if (this._activeBuffer.x >= this._bufferService.cols) return true;
      let i3 = e3.params[0] || 1;
      for (; i3--; ) this._activeBuffer.x = this._activeBuffer.prevStop();
      return true;
    }
    selectProtected(e3) {
      let i3 = e3.params[0];
      return i3 === 1 && (this._curAttrData.bg |= 536870912), (i3 === 2 || i3 === 0) && (this._curAttrData.bg &= -536870913), true;
    }
    _eraseInBufferLine(e3, i3, r3, n2 = false, o5 = false) {
      let l3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e3);
      l3.replaceCells(i3, r3, this._activeBuffer.getNullCell(this._eraseAttrData()), o5), n2 && (l3.isWrapped = false);
    }
    _resetBufferLine(e3, i3 = false) {
      let r3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e3);
      r3 && (r3.fill(this._activeBuffer.getNullCell(this._eraseAttrData()), i3), this._bufferService.buffer.clearMarkers(this._activeBuffer.ybase + e3), r3.isWrapped = false);
    }
    eraseInDisplay(e3, i3 = false) {
      this._restrictCursor(this._bufferService.cols);
      let r3;
      switch (e3.params[0]) {
        case 0:
          for (r3 = this._activeBuffer.y, this._dirtyRowTracker.markDirty(r3), this._eraseInBufferLine(r3++, this._activeBuffer.x, this._bufferService.cols, this._activeBuffer.x === 0, i3); r3 < this._bufferService.rows; r3++) this._resetBufferLine(r3, i3);
          this._dirtyRowTracker.markDirty(r3);
          break;
        case 1:
          for (r3 = this._activeBuffer.y, this._dirtyRowTracker.markDirty(r3), this._eraseInBufferLine(r3, 0, this._activeBuffer.x + 1, true, i3), this._activeBuffer.x + 1 >= this._bufferService.cols && (this._activeBuffer.lines.get(r3 + 1).isWrapped = false); r3--; ) this._resetBufferLine(r3, i3);
          this._dirtyRowTracker.markDirty(0);
          break;
        case 2:
          if (this._optionsService.rawOptions.scrollOnEraseInDisplay) {
            for (r3 = this._bufferService.rows, this._dirtyRowTracker.markRangeDirty(0, r3 - 1); r3-- && !this._activeBuffer.lines.get(this._activeBuffer.ybase + r3)?.getTrimmedLength(); ) ;
            for (; r3 >= 0; r3--) this._bufferService.scroll(this._eraseAttrData());
          } else {
            for (r3 = this._bufferService.rows, this._dirtyRowTracker.markDirty(r3 - 1); r3--; ) this._resetBufferLine(r3, i3);
            this._dirtyRowTracker.markDirty(0);
          }
          break;
        case 3:
          let n2 = this._activeBuffer.lines.length - this._bufferService.rows;
          n2 > 0 && (this._activeBuffer.lines.trimStart(n2), this._activeBuffer.ybase = Math.max(this._activeBuffer.ybase - n2, 0), this._activeBuffer.ydisp = Math.max(this._activeBuffer.ydisp - n2, 0), this._onScroll.fire(0));
          break;
      }
      return true;
    }
    eraseInLine(e3, i3 = false) {
      switch (this._restrictCursor(this._bufferService.cols), e3.params[0]) {
        case 0:
          this._eraseInBufferLine(this._activeBuffer.y, this._activeBuffer.x, this._bufferService.cols, this._activeBuffer.x === 0, i3);
          break;
        case 1:
          this._eraseInBufferLine(this._activeBuffer.y, 0, this._activeBuffer.x + 1, false, i3);
          break;
        case 2:
          this._eraseInBufferLine(this._activeBuffer.y, 0, this._bufferService.cols, true, i3);
          break;
      }
      return this._dirtyRowTracker.markDirty(this._activeBuffer.y), true;
    }
    insertLines(e3) {
      this._restrictCursor();
      let i3 = e3.params[0] || 1;
      if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
      let r3 = this._activeBuffer.ybase + this._activeBuffer.y, n2 = this._bufferService.rows - 1 - this._activeBuffer.scrollBottom, o5 = this._bufferService.rows - 1 + this._activeBuffer.ybase - n2 + 1;
      for (; i3--; ) this._activeBuffer.lines.splice(o5 - 1, 1), this._activeBuffer.lines.splice(r3, 0, this._activeBuffer.getBlankLine(this._eraseAttrData()));
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.y, this._activeBuffer.scrollBottom), this._activeBuffer.x = 0, true;
    }
    deleteLines(e3) {
      this._restrictCursor();
      let i3 = e3.params[0] || 1;
      if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
      let r3 = this._activeBuffer.ybase + this._activeBuffer.y, n2;
      for (n2 = this._bufferService.rows - 1 - this._activeBuffer.scrollBottom, n2 = this._bufferService.rows - 1 + this._activeBuffer.ybase - n2; i3--; ) this._activeBuffer.lines.splice(r3, 1), this._activeBuffer.lines.splice(n2, 0, this._activeBuffer.getBlankLine(this._eraseAttrData()));
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.y, this._activeBuffer.scrollBottom), this._activeBuffer.x = 0, true;
    }
    insertChars(e3) {
      this._restrictCursor();
      let i3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
      return i3 && (i3.insertCells(this._activeBuffer.x, e3.params[0] || 1, this._activeBuffer.getNullCell(this._eraseAttrData())), this._dirtyRowTracker.markDirty(this._activeBuffer.y)), true;
    }
    deleteChars(e3) {
      this._restrictCursor();
      let i3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
      return i3 && (i3.deleteCells(this._activeBuffer.x, e3.params[0] || 1, this._activeBuffer.getNullCell(this._eraseAttrData())), this._dirtyRowTracker.markDirty(this._activeBuffer.y)), true;
    }
    scrollUp(e3) {
      let i3 = e3.params[0] || 1;
      for (; i3--; ) this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollTop, 1), this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollBottom, 0, this._activeBuffer.getBlankLine(this._eraseAttrData()));
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
    }
    scrollDown(e3) {
      let i3 = e3.params[0] || 1;
      for (; i3--; ) this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollBottom, 1), this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollTop, 0, this._activeBuffer.getBlankLine(X));
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
    }
    scrollLeft(e3) {
      if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
      let i3 = e3.params[0] || 1;
      for (let r3 = this._activeBuffer.scrollTop; r3 <= this._activeBuffer.scrollBottom; ++r3) {
        let n2 = this._activeBuffer.lines.get(this._activeBuffer.ybase + r3);
        n2.deleteCells(0, i3, this._activeBuffer.getNullCell(this._eraseAttrData())), n2.isWrapped = false;
      }
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
    }
    scrollRight(e3) {
      if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
      let i3 = e3.params[0] || 1;
      for (let r3 = this._activeBuffer.scrollTop; r3 <= this._activeBuffer.scrollBottom; ++r3) {
        let n2 = this._activeBuffer.lines.get(this._activeBuffer.ybase + r3);
        n2.insertCells(0, i3, this._activeBuffer.getNullCell(this._eraseAttrData())), n2.isWrapped = false;
      }
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
    }
    insertColumns(e3) {
      if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
      let i3 = e3.params[0] || 1;
      for (let r3 = this._activeBuffer.scrollTop; r3 <= this._activeBuffer.scrollBottom; ++r3) {
        let n2 = this._activeBuffer.lines.get(this._activeBuffer.ybase + r3);
        n2.insertCells(this._activeBuffer.x, i3, this._activeBuffer.getNullCell(this._eraseAttrData())), n2.isWrapped = false;
      }
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
    }
    deleteColumns(e3) {
      if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
      let i3 = e3.params[0] || 1;
      for (let r3 = this._activeBuffer.scrollTop; r3 <= this._activeBuffer.scrollBottom; ++r3) {
        let n2 = this._activeBuffer.lines.get(this._activeBuffer.ybase + r3);
        n2.deleteCells(this._activeBuffer.x, i3, this._activeBuffer.getNullCell(this._eraseAttrData())), n2.isWrapped = false;
      }
      return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
    }
    eraseChars(e3) {
      this._restrictCursor();
      let i3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
      return i3 && (i3.replaceCells(this._activeBuffer.x, this._activeBuffer.x + (e3.params[0] || 1), this._activeBuffer.getNullCell(this._eraseAttrData())), this._dirtyRowTracker.markDirty(this._activeBuffer.y)), true;
    }
    repeatPrecedingCharacter(e3) {
      let i3 = this._parser.precedingJoinState;
      if (!i3) return true;
      let r3 = e3.params[0] || 1, n2 = Ae2.extractWidth(i3), o5 = this._activeBuffer.x - n2, a7 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).getString(o5), u3 = new Uint32Array(a7.length * r3), h4 = 0;
      for (let d2 = 0; d2 < a7.length; ) {
        let _5 = a7.codePointAt(d2) || 0;
        u3[h4++] = _5, d2 += _5 > 65535 ? 2 : 1;
      }
      let c3 = h4;
      for (let d2 = 1; d2 < r3; ++d2) u3.copyWithin(c3, 0, h4), c3 += h4;
      return this.print(u3, 0, c3), true;
    }
    sendDeviceAttributesPrimary(e3) {
      return e3.params[0] > 0 || (this._is("xterm") || this._is("rxvt-unicode") || this._is("screen") ? this._coreService.triggerDataEvent(b.ESC + "[?1;2c") : this._is("linux") && this._coreService.triggerDataEvent(b.ESC + "[?6c")), true;
    }
    sendDeviceAttributesSecondary(e3) {
      return e3.params[0] > 0 || (this._is("xterm") ? this._coreService.triggerDataEvent(b.ESC + "[>0;276;0c") : this._is("rxvt-unicode") ? this._coreService.triggerDataEvent(b.ESC + "[>85;95;0c") : this._is("linux") ? this._coreService.triggerDataEvent(e3.params[0] + "c") : this._is("screen") && this._coreService.triggerDataEvent(b.ESC + "[>83;40003;0c")), true;
    }
    _is(e3) {
      return (this._optionsService.rawOptions.termName + "").indexOf(e3) === 0;
    }
    setMode(e3) {
      for (let i3 = 0; i3 < e3.length; i3++) switch (e3.params[i3]) {
        case 4:
          this._coreService.modes.insertMode = true;
          break;
        case 20:
          this._optionsService.options.convertEol = true;
          break;
      }
      return true;
    }
    setModePrivate(e3) {
      for (let i3 = 0; i3 < e3.length; i3++) switch (e3.params[i3]) {
        case 1:
          this._coreService.decPrivateModes.applicationCursorKeys = true;
          break;
        case 2:
          this._charsetService.setgCharset(0, Je2), this._charsetService.setgCharset(1, Je2), this._charsetService.setgCharset(2, Je2), this._charsetService.setgCharset(3, Je2);
          break;
        case 3:
          this._optionsService.rawOptions.windowOptions.setWinLines && (this._bufferService.resize(132, this._bufferService.rows), this._onRequestReset.fire());
          break;
        case 6:
          this._coreService.decPrivateModes.origin = true, this._setCursor(0, 0);
          break;
        case 7:
          this._coreService.decPrivateModes.wraparound = true;
          break;
        case 12:
          this._optionsService.options.cursorBlink = true;
          break;
        case 45:
          this._coreService.decPrivateModes.reverseWraparound = true;
          break;
        case 66:
          this._logService.debug("Serial port requested application keypad."), this._coreService.decPrivateModes.applicationKeypad = true, this._onRequestSyncScrollBar.fire();
          break;
        case 9:
          this._coreMouseService.activeProtocol = "X10";
          break;
        case 1e3:
          this._coreMouseService.activeProtocol = "VT200";
          break;
        case 1002:
          this._coreMouseService.activeProtocol = "DRAG";
          break;
        case 1003:
          this._coreMouseService.activeProtocol = "ANY";
          break;
        case 1004:
          this._coreService.decPrivateModes.sendFocus = true, this._onRequestSendFocus.fire();
          break;
        case 1005:
          this._logService.debug("DECSET 1005 not supported (see #2507)");
          break;
        case 1006:
          this._coreMouseService.activeEncoding = "SGR";
          break;
        case 1015:
          this._logService.debug("DECSET 1015 not supported (see #2507)");
          break;
        case 1016:
          this._coreMouseService.activeEncoding = "SGR_PIXELS";
          break;
        case 25:
          this._coreService.isCursorHidden = false;
          break;
        case 1048:
          this.saveCursor();
          break;
        case 1049:
          this.saveCursor();
        case 47:
        case 1047:
          this._bufferService.buffers.activateAltBuffer(this._eraseAttrData()), this._coreService.isCursorInitialized = true, this._onRequestRefreshRows.fire(void 0), this._onRequestSyncScrollBar.fire();
          break;
        case 2004:
          this._coreService.decPrivateModes.bracketedPasteMode = true;
          break;
        case 2026:
          this._coreService.decPrivateModes.synchronizedOutput = true;
          break;
      }
      return true;
    }
    resetMode(e3) {
      for (let i3 = 0; i3 < e3.length; i3++) switch (e3.params[i3]) {
        case 4:
          this._coreService.modes.insertMode = false;
          break;
        case 20:
          this._optionsService.options.convertEol = false;
          break;
      }
      return true;
    }
    resetModePrivate(e3) {
      for (let i3 = 0; i3 < e3.length; i3++) switch (e3.params[i3]) {
        case 1:
          this._coreService.decPrivateModes.applicationCursorKeys = false;
          break;
        case 3:
          this._optionsService.rawOptions.windowOptions.setWinLines && (this._bufferService.resize(80, this._bufferService.rows), this._onRequestReset.fire());
          break;
        case 6:
          this._coreService.decPrivateModes.origin = false, this._setCursor(0, 0);
          break;
        case 7:
          this._coreService.decPrivateModes.wraparound = false;
          break;
        case 12:
          this._optionsService.options.cursorBlink = false;
          break;
        case 45:
          this._coreService.decPrivateModes.reverseWraparound = false;
          break;
        case 66:
          this._logService.debug("Switching back to normal keypad."), this._coreService.decPrivateModes.applicationKeypad = false, this._onRequestSyncScrollBar.fire();
          break;
        case 9:
        case 1e3:
        case 1002:
        case 1003:
          this._coreMouseService.activeProtocol = "NONE";
          break;
        case 1004:
          this._coreService.decPrivateModes.sendFocus = false;
          break;
        case 1005:
          this._logService.debug("DECRST 1005 not supported (see #2507)");
          break;
        case 1006:
          this._coreMouseService.activeEncoding = "DEFAULT";
          break;
        case 1015:
          this._logService.debug("DECRST 1015 not supported (see #2507)");
          break;
        case 1016:
          this._coreMouseService.activeEncoding = "DEFAULT";
          break;
        case 25:
          this._coreService.isCursorHidden = true;
          break;
        case 1048:
          this.restoreCursor();
          break;
        case 1049:
        case 47:
        case 1047:
          this._bufferService.buffers.activateNormalBuffer(), e3.params[i3] === 1049 && this.restoreCursor(), this._coreService.isCursorInitialized = true, this._onRequestRefreshRows.fire(void 0), this._onRequestSyncScrollBar.fire();
          break;
        case 2004:
          this._coreService.decPrivateModes.bracketedPasteMode = false;
          break;
        case 2026:
          this._coreService.decPrivateModes.synchronizedOutput = false, this._onRequestRefreshRows.fire(void 0);
          break;
      }
      return true;
    }
    requestMode(e3, i3) {
      let r3;
      ((P3) => (P3[P3.NOT_RECOGNIZED = 0] = "NOT_RECOGNIZED", P3[P3.SET = 1] = "SET", P3[P3.RESET = 2] = "RESET", P3[P3.PERMANENTLY_SET = 3] = "PERMANENTLY_SET", P3[P3.PERMANENTLY_RESET = 4] = "PERMANENTLY_RESET"))(r3 ||= {});
      let n2 = this._coreService.decPrivateModes, { activeProtocol: o5, activeEncoding: l3 } = this._coreMouseService, a7 = this._coreService, { buffers: u3, cols: h4 } = this._bufferService, { active: c3, alt: d2 } = u3, _5 = this._optionsService.rawOptions, p3 = (A3, R) => (a7.triggerDataEvent(`${b.ESC}[${i3 ? "" : "?"}${A3};${R}$y`), true), m3 = (A3) => A3 ? 1 : 2, f4 = e3.params[0];
      return i3 ? f4 === 2 ? p3(f4, 4) : f4 === 4 ? p3(f4, m3(a7.modes.insertMode)) : f4 === 12 ? p3(f4, 3) : f4 === 20 ? p3(f4, m3(_5.convertEol)) : p3(f4, 0) : f4 === 1 ? p3(f4, m3(n2.applicationCursorKeys)) : f4 === 3 ? p3(f4, _5.windowOptions.setWinLines ? h4 === 80 ? 2 : h4 === 132 ? 1 : 0 : 0) : f4 === 6 ? p3(f4, m3(n2.origin)) : f4 === 7 ? p3(f4, m3(n2.wraparound)) : f4 === 8 ? p3(f4, 3) : f4 === 9 ? p3(f4, m3(o5 === "X10")) : f4 === 12 ? p3(f4, m3(_5.cursorBlink)) : f4 === 25 ? p3(f4, m3(!a7.isCursorHidden)) : f4 === 45 ? p3(f4, m3(n2.reverseWraparound)) : f4 === 66 ? p3(f4, m3(n2.applicationKeypad)) : f4 === 67 ? p3(f4, 4) : f4 === 1e3 ? p3(f4, m3(o5 === "VT200")) : f4 === 1002 ? p3(f4, m3(o5 === "DRAG")) : f4 === 1003 ? p3(f4, m3(o5 === "ANY")) : f4 === 1004 ? p3(f4, m3(n2.sendFocus)) : f4 === 1005 ? p3(f4, 4) : f4 === 1006 ? p3(f4, m3(l3 === "SGR")) : f4 === 1015 ? p3(f4, 4) : f4 === 1016 ? p3(f4, m3(l3 === "SGR_PIXELS")) : f4 === 1048 ? p3(f4, 1) : f4 === 47 || f4 === 1047 || f4 === 1049 ? p3(f4, m3(c3 === d2)) : f4 === 2004 ? p3(f4, m3(n2.bracketedPasteMode)) : f4 === 2026 ? p3(f4, m3(n2.synchronizedOutput)) : p3(f4, 0);
    }
    _updateAttrColor(e3, i3, r3, n2, o5) {
      return i3 === 2 ? (e3 |= 50331648, e3 &= -16777216, e3 |= De2.fromColorRGB([r3, n2, o5])) : i3 === 5 && (e3 &= -50331904, e3 |= 33554432 | r3 & 255), e3;
    }
    _extractColor(e3, i3, r3) {
      let n2 = [0, 0, -1, 0, 0, 0], o5 = 0, l3 = 0;
      do {
        if (n2[l3 + o5] = e3.params[i3 + l3], e3.hasSubParams(i3 + l3)) {
          let a7 = e3.getSubParams(i3 + l3), u3 = 0;
          do
            n2[1] === 5 && (o5 = 1), n2[l3 + u3 + 1 + o5] = a7[u3];
          while (++u3 < a7.length && u3 + l3 + 1 + o5 < n2.length);
          break;
        }
        if (n2[1] === 5 && l3 + o5 >= 2 || n2[1] === 2 && l3 + o5 >= 5) break;
        n2[1] && (o5 = 1);
      } while (++l3 + i3 < e3.length && l3 + o5 < n2.length);
      for (let a7 = 2; a7 < n2.length; ++a7) n2[a7] === -1 && (n2[a7] = 0);
      switch (n2[0]) {
        case 38:
          r3.fg = this._updateAttrColor(r3.fg, n2[1], n2[3], n2[4], n2[5]);
          break;
        case 48:
          r3.bg = this._updateAttrColor(r3.bg, n2[1], n2[3], n2[4], n2[5]);
          break;
        case 58:
          r3.extended = r3.extended.clone(), r3.extended.underlineColor = this._updateAttrColor(r3.extended.underlineColor, n2[1], n2[3], n2[4], n2[5]);
      }
      return l3;
    }
    _processUnderline(e3, i3) {
      i3.extended = i3.extended.clone(), (!~e3 || e3 > 5) && (e3 = 1), i3.extended.underlineStyle = e3, i3.fg |= 268435456, e3 === 0 && (i3.fg &= -268435457), i3.updateExtended();
    }
    _processSGR0(e3) {
      e3.fg = X.fg, e3.bg = X.bg, e3.extended = e3.extended.clone(), e3.extended.underlineStyle = 0, e3.extended.underlineColor &= -67108864, e3.updateExtended();
    }
    charAttributes(e3) {
      if (e3.length === 1 && e3.params[0] === 0) return this._processSGR0(this._curAttrData), true;
      let i3 = e3.length, r3, n2 = this._curAttrData;
      for (let o5 = 0; o5 < i3; o5++) r3 = e3.params[o5], r3 >= 30 && r3 <= 37 ? (n2.fg &= -50331904, n2.fg |= 16777216 | r3 - 30) : r3 >= 40 && r3 <= 47 ? (n2.bg &= -50331904, n2.bg |= 16777216 | r3 - 40) : r3 >= 90 && r3 <= 97 ? (n2.fg &= -50331904, n2.fg |= 16777216 | r3 - 90 | 8) : r3 >= 100 && r3 <= 107 ? (n2.bg &= -50331904, n2.bg |= 16777216 | r3 - 100 | 8) : r3 === 0 ? this._processSGR0(n2) : r3 === 1 ? n2.fg |= 134217728 : r3 === 3 ? n2.bg |= 67108864 : r3 === 4 ? (n2.fg |= 268435456, this._processUnderline(e3.hasSubParams(o5) ? e3.getSubParams(o5)[0] : 1, n2)) : r3 === 5 ? n2.fg |= 536870912 : r3 === 7 ? n2.fg |= 67108864 : r3 === 8 ? n2.fg |= 1073741824 : r3 === 9 ? n2.fg |= 2147483648 : r3 === 2 ? n2.bg |= 134217728 : r3 === 21 ? this._processUnderline(2, n2) : r3 === 22 ? (n2.fg &= -134217729, n2.bg &= -134217729) : r3 === 23 ? n2.bg &= -67108865 : r3 === 24 ? (n2.fg &= -268435457, this._processUnderline(0, n2)) : r3 === 25 ? n2.fg &= -536870913 : r3 === 27 ? n2.fg &= -67108865 : r3 === 28 ? n2.fg &= -1073741825 : r3 === 29 ? n2.fg &= 2147483647 : r3 === 39 ? (n2.fg &= -67108864, n2.fg |= X.fg & 16777215) : r3 === 49 ? (n2.bg &= -67108864, n2.bg |= X.bg & 16777215) : r3 === 38 || r3 === 48 || r3 === 58 ? o5 += this._extractColor(e3, o5, n2) : r3 === 53 ? n2.bg |= 1073741824 : r3 === 55 ? n2.bg &= -1073741825 : r3 === 59 ? (n2.extended = n2.extended.clone(), n2.extended.underlineColor = -1, n2.updateExtended()) : r3 === 100 ? (n2.fg &= -67108864, n2.fg |= X.fg & 16777215, n2.bg &= -67108864, n2.bg |= X.bg & 16777215) : this._logService.debug("Unknown SGR attribute: %d.", r3);
      return true;
    }
    deviceStatus(e3) {
      switch (e3.params[0]) {
        case 5:
          this._coreService.triggerDataEvent(`${b.ESC}[0n`);
          break;
        case 6:
          let i3 = this._activeBuffer.y + 1, r3 = this._activeBuffer.x + 1;
          this._coreService.triggerDataEvent(`${b.ESC}[${i3};${r3}R`);
          break;
      }
      return true;
    }
    deviceStatusPrivate(e3) {
      switch (e3.params[0]) {
        case 6:
          let i3 = this._activeBuffer.y + 1, r3 = this._activeBuffer.x + 1;
          this._coreService.triggerDataEvent(`${b.ESC}[?${i3};${r3}R`);
          break;
        case 15:
          break;
        case 25:
          break;
        case 26:
          break;
        case 53:
          break;
      }
      return true;
    }
    softReset(e3) {
      return this._coreService.isCursorHidden = false, this._onRequestSyncScrollBar.fire(), this._activeBuffer.scrollTop = 0, this._activeBuffer.scrollBottom = this._bufferService.rows - 1, this._curAttrData = X.clone(), this._coreService.reset(), this._charsetService.reset(), this._activeBuffer.savedX = 0, this._activeBuffer.savedY = this._activeBuffer.ybase, this._activeBuffer.savedCurAttrData.fg = this._curAttrData.fg, this._activeBuffer.savedCurAttrData.bg = this._curAttrData.bg, this._activeBuffer.savedCharset = this._charsetService.charset, this._coreService.decPrivateModes.origin = false, true;
    }
    setCursorStyle(e3) {
      let i3 = e3.length === 0 ? 1 : e3.params[0];
      if (i3 === 0) this._coreService.decPrivateModes.cursorStyle = void 0, this._coreService.decPrivateModes.cursorBlink = void 0;
      else {
        switch (i3) {
          case 1:
          case 2:
            this._coreService.decPrivateModes.cursorStyle = "block";
            break;
          case 3:
          case 4:
            this._coreService.decPrivateModes.cursorStyle = "underline";
            break;
          case 5:
          case 6:
            this._coreService.decPrivateModes.cursorStyle = "bar";
            break;
        }
        let r3 = i3 % 2 === 1;
        this._coreService.decPrivateModes.cursorBlink = r3;
      }
      return true;
    }
    setScrollRegion(e3) {
      let i3 = e3.params[0] || 1, r3;
      return (e3.length < 2 || (r3 = e3.params[1]) > this._bufferService.rows || r3 === 0) && (r3 = this._bufferService.rows), r3 > i3 && (this._activeBuffer.scrollTop = i3 - 1, this._activeBuffer.scrollBottom = r3 - 1, this._setCursor(0, 0)), true;
    }
    windowOptions(e3) {
      if (!bl(e3.params[0], this._optionsService.rawOptions.windowOptions)) return true;
      let i3 = e3.length > 1 ? e3.params[1] : 0;
      switch (e3.params[0]) {
        case 14:
          i3 !== 2 && this._onRequestWindowsOptionsReport.fire(0);
          break;
        case 16:
          this._onRequestWindowsOptionsReport.fire(1);
          break;
        case 18:
          this._bufferService && this._coreService.triggerDataEvent(`${b.ESC}[8;${this._bufferService.rows};${this._bufferService.cols}t`);
          break;
        case 22:
          (i3 === 0 || i3 === 2) && (this._windowTitleStack.push(this._windowTitle), this._windowTitleStack.length > _l && this._windowTitleStack.shift()), (i3 === 0 || i3 === 1) && (this._iconNameStack.push(this._iconName), this._iconNameStack.length > _l && this._iconNameStack.shift());
          break;
        case 23:
          (i3 === 0 || i3 === 2) && this._windowTitleStack.length && this.setTitle(this._windowTitleStack.pop()), (i3 === 0 || i3 === 1) && this._iconNameStack.length && this.setIconName(this._iconNameStack.pop());
          break;
      }
      return true;
    }
    saveCursor(e3) {
      return this._activeBuffer.savedX = this._activeBuffer.x, this._activeBuffer.savedY = this._activeBuffer.ybase + this._activeBuffer.y, this._activeBuffer.savedCurAttrData.fg = this._curAttrData.fg, this._activeBuffer.savedCurAttrData.bg = this._curAttrData.bg, this._activeBuffer.savedCharset = this._charsetService.charset, true;
    }
    restoreCursor(e3) {
      return this._activeBuffer.x = this._activeBuffer.savedX || 0, this._activeBuffer.y = Math.max(this._activeBuffer.savedY - this._activeBuffer.ybase, 0), this._curAttrData.fg = this._activeBuffer.savedCurAttrData.fg, this._curAttrData.bg = this._activeBuffer.savedCurAttrData.bg, this._charsetService.charset = this._savedCharset, this._activeBuffer.savedCharset && (this._charsetService.charset = this._activeBuffer.savedCharset), this._restrictCursor(), true;
    }
    setTitle(e3) {
      return this._windowTitle = e3, this._onTitleChange.fire(e3), true;
    }
    setIconName(e3) {
      return this._iconName = e3, true;
    }
    setOrReportIndexedColor(e3) {
      let i3 = [], r3 = e3.split(";");
      for (; r3.length > 1; ) {
        let n2 = r3.shift(), o5 = r3.shift();
        if (/^\d+$/.exec(n2)) {
          let l3 = parseInt(n2);
          if (Sl(l3)) if (o5 === "?") i3.push({ type: 0, index: l3 });
          else {
            let a7 = Ws(o5);
            a7 && i3.push({ type: 1, index: l3, color: a7 });
          }
        }
      }
      return i3.length && this._onColor.fire(i3), true;
    }
    setHyperlink(e3) {
      let i3 = e3.indexOf(";");
      if (i3 === -1) return true;
      let r3 = e3.slice(0, i3).trim(), n2 = e3.slice(i3 + 1);
      return n2 ? this._createHyperlink(r3, n2) : r3.trim() ? false : this._finishHyperlink();
    }
    _createHyperlink(e3, i3) {
      this._getCurrentLinkId() && this._finishHyperlink();
      let r3 = e3.split(":"), n2, o5 = r3.findIndex((l3) => l3.startsWith("id="));
      return o5 !== -1 && (n2 = r3[o5].slice(3) || void 0), this._curAttrData.extended = this._curAttrData.extended.clone(), this._curAttrData.extended.urlId = this._oscLinkService.registerLink({ id: n2, uri: i3 }), this._curAttrData.updateExtended(), true;
    }
    _finishHyperlink() {
      return this._curAttrData.extended = this._curAttrData.extended.clone(), this._curAttrData.extended.urlId = 0, this._curAttrData.updateExtended(), true;
    }
    _setOrReportSpecialColor(e3, i3) {
      let r3 = e3.split(";");
      for (let n2 = 0; n2 < r3.length && !(i3 >= this._specialColors.length); ++n2, ++i3) if (r3[n2] === "?") this._onColor.fire([{ type: 0, index: this._specialColors[i3] }]);
      else {
        let o5 = Ws(r3[n2]);
        o5 && this._onColor.fire([{ type: 1, index: this._specialColors[i3], color: o5 }]);
      }
      return true;
    }
    setOrReportFgColor(e3) {
      return this._setOrReportSpecialColor(e3, 0);
    }
    setOrReportBgColor(e3) {
      return this._setOrReportSpecialColor(e3, 1);
    }
    setOrReportCursorColor(e3) {
      return this._setOrReportSpecialColor(e3, 2);
    }
    restoreIndexedColor(e3) {
      if (!e3) return this._onColor.fire([{ type: 2 }]), true;
      let i3 = [], r3 = e3.split(";");
      for (let n2 = 0; n2 < r3.length; ++n2) if (/^\d+$/.exec(r3[n2])) {
        let o5 = parseInt(r3[n2]);
        Sl(o5) && i3.push({ type: 2, index: o5 });
      }
      return i3.length && this._onColor.fire(i3), true;
    }
    restoreFgColor(e3) {
      return this._onColor.fire([{ type: 2, index: 256 }]), true;
    }
    restoreBgColor(e3) {
      return this._onColor.fire([{ type: 2, index: 257 }]), true;
    }
    restoreCursorColor(e3) {
      return this._onColor.fire([{ type: 2, index: 258 }]), true;
    }
    nextLine() {
      return this._activeBuffer.x = 0, this.index(), true;
    }
    keypadApplicationMode() {
      return this._logService.debug("Serial port requested application keypad."), this._coreService.decPrivateModes.applicationKeypad = true, this._onRequestSyncScrollBar.fire(), true;
    }
    keypadNumericMode() {
      return this._logService.debug("Switching back to normal keypad."), this._coreService.decPrivateModes.applicationKeypad = false, this._onRequestSyncScrollBar.fire(), true;
    }
    selectDefaultCharset() {
      return this._charsetService.setgLevel(0), this._charsetService.setgCharset(0, Je2), true;
    }
    selectCharset(e3) {
      return e3.length !== 2 ? (this.selectDefaultCharset(), true) : (e3[0] === "/" || this._charsetService.setgCharset(mc[e3[0]], ne2[e3[1]] || Je2), true);
    }
    index() {
      return this._restrictCursor(), this._activeBuffer.y++, this._activeBuffer.y === this._activeBuffer.scrollBottom + 1 ? (this._activeBuffer.y--, this._bufferService.scroll(this._eraseAttrData())) : this._activeBuffer.y >= this._bufferService.rows && (this._activeBuffer.y = this._bufferService.rows - 1), this._restrictCursor(), true;
    }
    tabSet() {
      return this._activeBuffer.tabs[this._activeBuffer.x] = true, true;
    }
    reverseIndex() {
      if (this._restrictCursor(), this._activeBuffer.y === this._activeBuffer.scrollTop) {
        let e3 = this._activeBuffer.scrollBottom - this._activeBuffer.scrollTop;
        this._activeBuffer.lines.shiftElements(this._activeBuffer.ybase + this._activeBuffer.y, e3, 1), this._activeBuffer.lines.set(this._activeBuffer.ybase + this._activeBuffer.y, this._activeBuffer.getBlankLine(this._eraseAttrData())), this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom);
      } else this._activeBuffer.y--, this._restrictCursor();
      return true;
    }
    fullReset() {
      return this._parser.reset(), this._onRequestReset.fire(), true;
    }
    reset() {
      this._curAttrData = X.clone(), this._eraseAttrDataInternal = X.clone();
    }
    _eraseAttrData() {
      return this._eraseAttrDataInternal.bg &= -67108864, this._eraseAttrDataInternal.bg |= this._curAttrData.bg & 67108863, this._eraseAttrDataInternal;
    }
    setgLevel(e3) {
      return this._charsetService.setgLevel(e3), true;
    }
    screenAlignmentPattern() {
      let e3 = new q2();
      e3.content = 1 << 22 | 69, e3.fg = this._curAttrData.fg, e3.bg = this._curAttrData.bg, this._setCursor(0, 0);
      for (let i3 = 0; i3 < this._bufferService.rows; ++i3) {
        let r3 = this._activeBuffer.ybase + this._activeBuffer.y + i3, n2 = this._activeBuffer.lines.get(r3);
        n2 && (n2.fill(e3), n2.isWrapped = false);
      }
      return this._dirtyRowTracker.markAllDirty(), this._setCursor(0, 0), true;
    }
    requestStatusString(e3, i3) {
      let r3 = (a7) => (this._coreService.triggerDataEvent(`${b.ESC}${a7}${b.ESC}\\`), true), n2 = this._bufferService.buffer, o5 = this._optionsService.rawOptions, l3 = { block: 2, underline: 4, bar: 6 };
      return r3(e3 === '"q' ? `P1$r${this._curAttrData.isProtected() ? 1 : 0}"q` : e3 === '"p' ? 'P1$r61;1"p' : e3 === "r" ? `P1$r${n2.scrollTop + 1};${n2.scrollBottom + 1}r` : e3 === "m" ? "P1$r0m" : e3 === " q" ? `P1$r${l3[o5.cursorStyle] - (o5.cursorBlink ? 1 : 0)} q` : "P0$r");
    }
    markRangeDirty(e3, i3) {
      this._dirtyRowTracker.markRangeDirty(e3, i3);
    }
  };
  var Zi = class {
    constructor(t3) {
      this._bufferService = t3;
      this.clearRange();
    }
    clearRange() {
      this.start = this._bufferService.buffer.y, this.end = this._bufferService.buffer.y;
    }
    markDirty(t3) {
      t3 < this.start ? this.start = t3 : t3 > this.end && (this.end = t3);
    }
    markRangeDirty(t3, e3) {
      t3 > e3 && (gl = t3, t3 = e3, e3 = gl), t3 < this.start && (this.start = t3), e3 > this.end && (this.end = e3);
    }
    markAllDirty() {
      this.markRangeDirty(0, this._bufferService.rows - 1);
    }
  };
  Zi = M([S2(0, F2)], Zi);
  function Sl(s17) {
    return 0 <= s17 && s17 < 256;
  }
  var _c = 5e7;
  var El = 12;
  var bc = 50;
  var gn2 = class extends D4 {
    constructor(e3) {
      super();
      this._action = e3;
      this._writeBuffer = [];
      this._callbacks = [];
      this._pendingData = 0;
      this._bufferOffset = 0;
      this._isSyncWriting = false;
      this._syncCalls = 0;
      this._didUserInput = false;
      this._onWriteParsed = this._register(new v3());
      this.onWriteParsed = this._onWriteParsed.event;
    }
    handleUserInput() {
      this._didUserInput = true;
    }
    writeSync(e3, i3) {
      if (i3 !== void 0 && this._syncCalls > i3) {
        this._syncCalls = 0;
        return;
      }
      if (this._pendingData += e3.length, this._writeBuffer.push(e3), this._callbacks.push(void 0), this._syncCalls++, this._isSyncWriting) return;
      this._isSyncWriting = true;
      let r3;
      for (; r3 = this._writeBuffer.shift(); ) {
        this._action(r3);
        let n2 = this._callbacks.shift();
        n2 && n2();
      }
      this._pendingData = 0, this._bufferOffset = 2147483647, this._isSyncWriting = false, this._syncCalls = 0;
    }
    write(e3, i3) {
      if (this._pendingData > _c) throw new Error("write data discarded, use flow control to avoid losing data");
      if (!this._writeBuffer.length) {
        if (this._bufferOffset = 0, this._didUserInput) {
          this._didUserInput = false, this._pendingData += e3.length, this._writeBuffer.push(e3), this._callbacks.push(i3), this._innerWrite();
          return;
        }
        setTimeout(() => this._innerWrite());
      }
      this._pendingData += e3.length, this._writeBuffer.push(e3), this._callbacks.push(i3);
    }
    _innerWrite(e3 = 0, i3 = true) {
      let r3 = e3 || performance.now();
      for (; this._writeBuffer.length > this._bufferOffset; ) {
        let n2 = this._writeBuffer[this._bufferOffset], o5 = this._action(n2, i3);
        if (o5) {
          let a7 = (u3) => performance.now() - r3 >= El ? setTimeout(() => this._innerWrite(0, u3)) : this._innerWrite(r3, u3);
          o5.catch((u3) => (queueMicrotask(() => {
            throw u3;
          }), Promise.resolve(false))).then(a7);
          return;
        }
        let l3 = this._callbacks[this._bufferOffset];
        if (l3 && l3(), this._bufferOffset++, this._pendingData -= n2.length, performance.now() - r3 >= El) break;
      }
      this._writeBuffer.length > this._bufferOffset ? (this._bufferOffset > bc && (this._writeBuffer = this._writeBuffer.slice(this._bufferOffset), this._callbacks = this._callbacks.slice(this._bufferOffset), this._bufferOffset = 0), setTimeout(() => this._innerWrite())) : (this._writeBuffer.length = 0, this._callbacks.length = 0, this._pendingData = 0, this._bufferOffset = 0), this._onWriteParsed.fire();
    }
  };
  var ui = class {
    constructor(t3) {
      this._bufferService = t3;
      this._nextId = 1;
      this._entriesWithId = /* @__PURE__ */ new Map();
      this._dataByLinkId = /* @__PURE__ */ new Map();
    }
    registerLink(t3) {
      let e3 = this._bufferService.buffer;
      if (t3.id === void 0) {
        let a7 = e3.addMarker(e3.ybase + e3.y), u3 = { data: t3, id: this._nextId++, lines: [a7] };
        return a7.onDispose(() => this._removeMarkerFromLink(u3, a7)), this._dataByLinkId.set(u3.id, u3), u3.id;
      }
      let i3 = t3, r3 = this._getEntryIdKey(i3), n2 = this._entriesWithId.get(r3);
      if (n2) return this.addLineToLink(n2.id, e3.ybase + e3.y), n2.id;
      let o5 = e3.addMarker(e3.ybase + e3.y), l3 = { id: this._nextId++, key: this._getEntryIdKey(i3), data: i3, lines: [o5] };
      return o5.onDispose(() => this._removeMarkerFromLink(l3, o5)), this._entriesWithId.set(l3.key, l3), this._dataByLinkId.set(l3.id, l3), l3.id;
    }
    addLineToLink(t3, e3) {
      let i3 = this._dataByLinkId.get(t3);
      if (i3 && i3.lines.every((r3) => r3.line !== e3)) {
        let r3 = this._bufferService.buffer.addMarker(e3);
        i3.lines.push(r3), r3.onDispose(() => this._removeMarkerFromLink(i3, r3));
      }
    }
    getLinkData(t3) {
      return this._dataByLinkId.get(t3)?.data;
    }
    _getEntryIdKey(t3) {
      return `${t3.id};;${t3.uri}`;
    }
    _removeMarkerFromLink(t3, e3) {
      let i3 = t3.lines.indexOf(e3);
      i3 !== -1 && (t3.lines.splice(i3, 1), t3.lines.length === 0 && (t3.data.id !== void 0 && this._entriesWithId.delete(t3.key), this._dataByLinkId.delete(t3.id)));
    }
  };
  ui = M([S2(0, F2)], ui);
  var Tl = false;
  var Sn2 = class extends D4 {
    constructor(e3) {
      super();
      this._windowsWrappingHeuristics = this._register(new ye());
      this._onBinary = this._register(new v3());
      this.onBinary = this._onBinary.event;
      this._onData = this._register(new v3());
      this.onData = this._onData.event;
      this._onLineFeed = this._register(new v3());
      this.onLineFeed = this._onLineFeed.event;
      this._onResize = this._register(new v3());
      this.onResize = this._onResize.event;
      this._onWriteParsed = this._register(new v3());
      this.onWriteParsed = this._onWriteParsed.event;
      this._onScroll = this._register(new v3());
      this._instantiationService = new ln2(), this.optionsService = this._register(new dn2(e3)), this._instantiationService.setService(H3, this.optionsService), this._bufferService = this._register(this._instantiationService.createInstance(ni)), this._instantiationService.setService(F2, this._bufferService), this._logService = this._register(this._instantiationService.createInstance(ii)), this._instantiationService.setService(nr2, this._logService), this.coreService = this._register(this._instantiationService.createInstance(li)), this._instantiationService.setService(ge2, this.coreService), this.coreMouseService = this._register(this._instantiationService.createInstance(ai)), this._instantiationService.setService(rr2, this.coreMouseService), this.unicodeService = this._register(this._instantiationService.createInstance(Ae2)), this._instantiationService.setService(Js, this.unicodeService), this._charsetService = this._instantiationService.createInstance(pn2), this._instantiationService.setService(Zs, this._charsetService), this._oscLinkService = this._instantiationService.createInstance(ui), this._instantiationService.setService(sr2, this._oscLinkService), this._inputHandler = this._register(new vn2(this._bufferService, this._charsetService, this.coreService, this._logService, this.optionsService, this._oscLinkService, this.coreMouseService, this.unicodeService)), this._register($2.forward(this._inputHandler.onLineFeed, this._onLineFeed)), this._register(this._inputHandler), this._register($2.forward(this._bufferService.onResize, this._onResize)), this._register($2.forward(this.coreService.onData, this._onData)), this._register($2.forward(this.coreService.onBinary, this._onBinary)), this._register(this.coreService.onRequestScrollToBottom(() => this.scrollToBottom(true))), this._register(this.coreService.onUserInput(() => this._writeBuffer.handleUserInput())), this._register(this.optionsService.onMultipleOptionChange(["windowsMode", "windowsPty"], () => this._handleWindowsPtyOptionChange())), this._register(this._bufferService.onScroll(() => {
        this._onScroll.fire({ position: this._bufferService.buffer.ydisp }), this._inputHandler.markRangeDirty(this._bufferService.buffer.scrollTop, this._bufferService.buffer.scrollBottom);
      })), this._writeBuffer = this._register(new gn2((i3, r3) => this._inputHandler.parse(i3, r3))), this._register($2.forward(this._writeBuffer.onWriteParsed, this._onWriteParsed));
    }
    get onScroll() {
      return this._onScrollApi || (this._onScrollApi = this._register(new v3()), this._onScroll.event((e3) => {
        this._onScrollApi?.fire(e3.position);
      })), this._onScrollApi.event;
    }
    get cols() {
      return this._bufferService.cols;
    }
    get rows() {
      return this._bufferService.rows;
    }
    get buffers() {
      return this._bufferService.buffers;
    }
    get options() {
      return this.optionsService.options;
    }
    set options(e3) {
      for (let i3 in e3) this.optionsService.options[i3] = e3[i3];
    }
    write(e3, i3) {
      this._writeBuffer.write(e3, i3);
    }
    writeSync(e3, i3) {
      this._logService.logLevel <= 3 && !Tl && (this._logService.warn("writeSync is unreliable and will be removed soon."), Tl = true), this._writeBuffer.writeSync(e3, i3);
    }
    input(e3, i3 = true) {
      this.coreService.triggerDataEvent(e3, i3);
    }
    resize(e3, i3) {
      isNaN(e3) || isNaN(i3) || (e3 = Math.max(e3, ks2), i3 = Math.max(i3, Cs), this._bufferService.resize(e3, i3));
    }
    scroll(e3, i3 = false) {
      this._bufferService.scroll(e3, i3);
    }
    scrollLines(e3, i3) {
      this._bufferService.scrollLines(e3, i3);
    }
    scrollPages(e3) {
      this.scrollLines(e3 * (this.rows - 1));
    }
    scrollToTop() {
      this.scrollLines(-this._bufferService.buffer.ydisp);
    }
    scrollToBottom(e3) {
      this.scrollLines(this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp);
    }
    scrollToLine(e3) {
      let i3 = e3 - this._bufferService.buffer.ydisp;
      i3 !== 0 && this.scrollLines(i3);
    }
    registerEscHandler(e3, i3) {
      return this._inputHandler.registerEscHandler(e3, i3);
    }
    registerDcsHandler(e3, i3) {
      return this._inputHandler.registerDcsHandler(e3, i3);
    }
    registerCsiHandler(e3, i3) {
      return this._inputHandler.registerCsiHandler(e3, i3);
    }
    registerOscHandler(e3, i3) {
      return this._inputHandler.registerOscHandler(e3, i3);
    }
    _setup() {
      this._handleWindowsPtyOptionChange();
    }
    reset() {
      this._inputHandler.reset(), this._bufferService.reset(), this._charsetService.reset(), this.coreService.reset(), this.coreMouseService.reset();
    }
    _handleWindowsPtyOptionChange() {
      let e3 = false, i3 = this.optionsService.rawOptions.windowsPty;
      i3 && i3.buildNumber !== void 0 && i3.buildNumber !== void 0 ? e3 = i3.backend === "conpty" && i3.buildNumber < 21376 : this.optionsService.rawOptions.windowsMode && (e3 = true), e3 ? this._enableWindowsWrappingHeuristics() : this._windowsWrappingHeuristics.clear();
    }
    _enableWindowsWrappingHeuristics() {
      if (!this._windowsWrappingHeuristics.value) {
        let e3 = [];
        e3.push(this.onLineFeed(Bs.bind(null, this._bufferService))), e3.push(this.registerCsiHandler({ final: "H" }, () => (Bs(this._bufferService), false))), this._windowsWrappingHeuristics.value = C3(() => {
          for (let i3 of e3) i3.dispose();
        });
      }
    }
  };
  var gc = { 48: ["0", ")"], 49: ["1", "!"], 50: ["2", "@"], 51: ["3", "#"], 52: ["4", "$"], 53: ["5", "%"], 54: ["6", "^"], 55: ["7", "&"], 56: ["8", "*"], 57: ["9", "("], 186: [";", ":"], 187: ["=", "+"], 188: [",", "<"], 189: ["-", "_"], 190: [".", ">"], 191: ["/", "?"], 192: ["`", "~"], 219: ["[", "{"], 220: ["\\", "|"], 221: ["]", "}"], 222: ["'", '"'] };
  function Il(s17, t3, e3, i3) {
    let r3 = { type: 0, cancel: false, key: void 0 }, n2 = (s17.shiftKey ? 1 : 0) | (s17.altKey ? 2 : 0) | (s17.ctrlKey ? 4 : 0) | (s17.metaKey ? 8 : 0);
    switch (s17.keyCode) {
      case 0:
        s17.key === "UIKeyInputUpArrow" ? t3 ? r3.key = b.ESC + "OA" : r3.key = b.ESC + "[A" : s17.key === "UIKeyInputLeftArrow" ? t3 ? r3.key = b.ESC + "OD" : r3.key = b.ESC + "[D" : s17.key === "UIKeyInputRightArrow" ? t3 ? r3.key = b.ESC + "OC" : r3.key = b.ESC + "[C" : s17.key === "UIKeyInputDownArrow" && (t3 ? r3.key = b.ESC + "OB" : r3.key = b.ESC + "[B");
        break;
      case 8:
        r3.key = s17.ctrlKey ? "\b" : b.DEL, s17.altKey && (r3.key = b.ESC + r3.key);
        break;
      case 9:
        if (s17.shiftKey) {
          r3.key = b.ESC + "[Z";
          break;
        }
        r3.key = b.HT, r3.cancel = true;
        break;
      case 13:
        r3.key = s17.altKey ? b.ESC + b.CR : b.CR, r3.cancel = true;
        break;
      case 27:
        r3.key = b.ESC, s17.altKey && (r3.key = b.ESC + b.ESC), r3.cancel = true;
        break;
      case 37:
        if (s17.metaKey) break;
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "D" : t3 ? r3.key = b.ESC + "OD" : r3.key = b.ESC + "[D";
        break;
      case 39:
        if (s17.metaKey) break;
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "C" : t3 ? r3.key = b.ESC + "OC" : r3.key = b.ESC + "[C";
        break;
      case 38:
        if (s17.metaKey) break;
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "A" : t3 ? r3.key = b.ESC + "OA" : r3.key = b.ESC + "[A";
        break;
      case 40:
        if (s17.metaKey) break;
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "B" : t3 ? r3.key = b.ESC + "OB" : r3.key = b.ESC + "[B";
        break;
      case 45:
        !s17.shiftKey && !s17.ctrlKey && (r3.key = b.ESC + "[2~");
        break;
      case 46:
        n2 ? r3.key = b.ESC + "[3;" + (n2 + 1) + "~" : r3.key = b.ESC + "[3~";
        break;
      case 36:
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "H" : t3 ? r3.key = b.ESC + "OH" : r3.key = b.ESC + "[H";
        break;
      case 35:
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "F" : t3 ? r3.key = b.ESC + "OF" : r3.key = b.ESC + "[F";
        break;
      case 33:
        s17.shiftKey ? r3.type = 2 : s17.ctrlKey ? r3.key = b.ESC + "[5;" + (n2 + 1) + "~" : r3.key = b.ESC + "[5~";
        break;
      case 34:
        s17.shiftKey ? r3.type = 3 : s17.ctrlKey ? r3.key = b.ESC + "[6;" + (n2 + 1) + "~" : r3.key = b.ESC + "[6~";
        break;
      case 112:
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "P" : r3.key = b.ESC + "OP";
        break;
      case 113:
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "Q" : r3.key = b.ESC + "OQ";
        break;
      case 114:
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "R" : r3.key = b.ESC + "OR";
        break;
      case 115:
        n2 ? r3.key = b.ESC + "[1;" + (n2 + 1) + "S" : r3.key = b.ESC + "OS";
        break;
      case 116:
        n2 ? r3.key = b.ESC + "[15;" + (n2 + 1) + "~" : r3.key = b.ESC + "[15~";
        break;
      case 117:
        n2 ? r3.key = b.ESC + "[17;" + (n2 + 1) + "~" : r3.key = b.ESC + "[17~";
        break;
      case 118:
        n2 ? r3.key = b.ESC + "[18;" + (n2 + 1) + "~" : r3.key = b.ESC + "[18~";
        break;
      case 119:
        n2 ? r3.key = b.ESC + "[19;" + (n2 + 1) + "~" : r3.key = b.ESC + "[19~";
        break;
      case 120:
        n2 ? r3.key = b.ESC + "[20;" + (n2 + 1) + "~" : r3.key = b.ESC + "[20~";
        break;
      case 121:
        n2 ? r3.key = b.ESC + "[21;" + (n2 + 1) + "~" : r3.key = b.ESC + "[21~";
        break;
      case 122:
        n2 ? r3.key = b.ESC + "[23;" + (n2 + 1) + "~" : r3.key = b.ESC + "[23~";
        break;
      case 123:
        n2 ? r3.key = b.ESC + "[24;" + (n2 + 1) + "~" : r3.key = b.ESC + "[24~";
        break;
      default:
        if (s17.ctrlKey && !s17.shiftKey && !s17.altKey && !s17.metaKey) s17.keyCode >= 65 && s17.keyCode <= 90 ? r3.key = String.fromCharCode(s17.keyCode - 64) : s17.keyCode === 32 ? r3.key = b.NUL : s17.keyCode >= 51 && s17.keyCode <= 55 ? r3.key = String.fromCharCode(s17.keyCode - 51 + 27) : s17.keyCode === 56 ? r3.key = b.DEL : s17.keyCode === 219 ? r3.key = b.ESC : s17.keyCode === 220 ? r3.key = b.FS : s17.keyCode === 221 && (r3.key = b.GS);
        else if ((!e3 || i3) && s17.altKey && !s17.metaKey) {
          let l3 = gc[s17.keyCode]?.[s17.shiftKey ? 1 : 0];
          if (l3) r3.key = b.ESC + l3;
          else if (s17.keyCode >= 65 && s17.keyCode <= 90) {
            let a7 = s17.ctrlKey ? s17.keyCode - 64 : s17.keyCode + 32, u3 = String.fromCharCode(a7);
            s17.shiftKey && (u3 = u3.toUpperCase()), r3.key = b.ESC + u3;
          } else if (s17.keyCode === 32) r3.key = b.ESC + (s17.ctrlKey ? b.NUL : " ");
          else if (s17.key === "Dead" && s17.code.startsWith("Key")) {
            let a7 = s17.code.slice(3, 4);
            s17.shiftKey || (a7 = a7.toLowerCase()), r3.key = b.ESC + a7, r3.cancel = true;
          }
        } else e3 && !s17.altKey && !s17.ctrlKey && !s17.shiftKey && s17.metaKey ? s17.keyCode === 65 && (r3.type = 1) : s17.key && !s17.ctrlKey && !s17.altKey && !s17.metaKey && s17.keyCode >= 48 && s17.key.length === 1 ? r3.key = s17.key : s17.key && s17.ctrlKey && (s17.key === "_" && (r3.key = b.US), s17.key === "@" && (r3.key = b.NUL));
        break;
    }
    return r3;
  }
  var ee = 0;
  var En2 = class {
    constructor(t3) {
      this._getKey = t3;
      this._array = [];
      this._insertedValues = [];
      this._flushInsertedTask = new Jt2();
      this._isFlushingInserted = false;
      this._deletedIndices = [];
      this._flushDeletedTask = new Jt2();
      this._isFlushingDeleted = false;
    }
    clear() {
      this._array.length = 0, this._insertedValues.length = 0, this._flushInsertedTask.clear(), this._isFlushingInserted = false, this._deletedIndices.length = 0, this._flushDeletedTask.clear(), this._isFlushingDeleted = false;
    }
    insert(t3) {
      this._flushCleanupDeleted(), this._insertedValues.length === 0 && this._flushInsertedTask.enqueue(() => this._flushInserted()), this._insertedValues.push(t3);
    }
    _flushInserted() {
      let t3 = this._insertedValues.sort((n2, o5) => this._getKey(n2) - this._getKey(o5)), e3 = 0, i3 = 0, r3 = new Array(this._array.length + this._insertedValues.length);
      for (let n2 = 0; n2 < r3.length; n2++) i3 >= this._array.length || this._getKey(t3[e3]) <= this._getKey(this._array[i3]) ? (r3[n2] = t3[e3], e3++) : r3[n2] = this._array[i3++];
      this._array = r3, this._insertedValues.length = 0;
    }
    _flushCleanupInserted() {
      !this._isFlushingInserted && this._insertedValues.length > 0 && this._flushInsertedTask.flush();
    }
    delete(t3) {
      if (this._flushCleanupInserted(), this._array.length === 0) return false;
      let e3 = this._getKey(t3);
      if (e3 === void 0 || (ee = this._search(e3), ee === -1) || this._getKey(this._array[ee]) !== e3) return false;
      do
        if (this._array[ee] === t3) return this._deletedIndices.length === 0 && this._flushDeletedTask.enqueue(() => this._flushDeleted()), this._deletedIndices.push(ee), true;
      while (++ee < this._array.length && this._getKey(this._array[ee]) === e3);
      return false;
    }
    _flushDeleted() {
      this._isFlushingDeleted = true;
      let t3 = this._deletedIndices.sort((n2, o5) => n2 - o5), e3 = 0, i3 = new Array(this._array.length - t3.length), r3 = 0;
      for (let n2 = 0; n2 < this._array.length; n2++) t3[e3] === n2 ? e3++ : i3[r3++] = this._array[n2];
      this._array = i3, this._deletedIndices.length = 0, this._isFlushingDeleted = false;
    }
    _flushCleanupDeleted() {
      !this._isFlushingDeleted && this._deletedIndices.length > 0 && this._flushDeletedTask.flush();
    }
    *getKeyIterator(t3) {
      if (this._flushCleanupInserted(), this._flushCleanupDeleted(), this._array.length !== 0 && (ee = this._search(t3), !(ee < 0 || ee >= this._array.length) && this._getKey(this._array[ee]) === t3)) do
        yield this._array[ee];
      while (++ee < this._array.length && this._getKey(this._array[ee]) === t3);
    }
    forEachByKey(t3, e3) {
      if (this._flushCleanupInserted(), this._flushCleanupDeleted(), this._array.length !== 0 && (ee = this._search(t3), !(ee < 0 || ee >= this._array.length) && this._getKey(this._array[ee]) === t3)) do
        e3(this._array[ee]);
      while (++ee < this._array.length && this._getKey(this._array[ee]) === t3);
    }
    values() {
      return this._flushCleanupInserted(), this._flushCleanupDeleted(), [...this._array].values();
    }
    _search(t3) {
      let e3 = 0, i3 = this._array.length - 1;
      for (; i3 >= e3; ) {
        let r3 = e3 + i3 >> 1, n2 = this._getKey(this._array[r3]);
        if (n2 > t3) i3 = r3 - 1;
        else if (n2 < t3) e3 = r3 + 1;
        else {
          for (; r3 > 0 && this._getKey(this._array[r3 - 1]) === t3; ) r3--;
          return r3;
        }
      }
      return e3;
    }
  };
  var Us = 0;
  var yl = 0;
  var Tn2 = class extends D4 {
    constructor() {
      super();
      this._decorations = new En2((e3) => e3?.marker.line);
      this._onDecorationRegistered = this._register(new v3());
      this.onDecorationRegistered = this._onDecorationRegistered.event;
      this._onDecorationRemoved = this._register(new v3());
      this.onDecorationRemoved = this._onDecorationRemoved.event;
      this._register(C3(() => this.reset()));
    }
    get decorations() {
      return this._decorations.values();
    }
    registerDecoration(e3) {
      if (e3.marker.isDisposed) return;
      let i3 = new Ks(e3);
      if (i3) {
        let r3 = i3.marker.onDispose(() => i3.dispose()), n2 = i3.onDispose(() => {
          n2.dispose(), i3 && (this._decorations.delete(i3) && this._onDecorationRemoved.fire(i3), r3.dispose());
        });
        this._decorations.insert(i3), this._onDecorationRegistered.fire(i3);
      }
      return i3;
    }
    reset() {
      for (let e3 of this._decorations.values()) e3.dispose();
      this._decorations.clear();
    }
    *getDecorationsAtCell(e3, i3, r3) {
      let n2 = 0, o5 = 0;
      for (let l3 of this._decorations.getKeyIterator(i3)) n2 = l3.options.x ?? 0, o5 = n2 + (l3.options.width ?? 1), e3 >= n2 && e3 < o5 && (!r3 || (l3.options.layer ?? "bottom") === r3) && (yield l3);
    }
    forEachDecorationAtCell(e3, i3, r3, n2) {
      this._decorations.forEachByKey(i3, (o5) => {
        Us = o5.options.x ?? 0, yl = Us + (o5.options.width ?? 1), e3 >= Us && e3 < yl && (!r3 || (o5.options.layer ?? "bottom") === r3) && n2(o5);
      });
    }
  };
  var Ks = class extends Ee2 {
    constructor(e3) {
      super();
      this.options = e3;
      this.onRenderEmitter = this.add(new v3());
      this.onRender = this.onRenderEmitter.event;
      this._onDispose = this.add(new v3());
      this.onDispose = this._onDispose.event;
      this._cachedBg = null;
      this._cachedFg = null;
      this.marker = e3.marker, this.options.overviewRulerOptions && !this.options.overviewRulerOptions.position && (this.options.overviewRulerOptions.position = "full");
    }
    get backgroundColorRGB() {
      return this._cachedBg === null && (this.options.backgroundColor ? this._cachedBg = z3.toColor(this.options.backgroundColor) : this._cachedBg = void 0), this._cachedBg;
    }
    get foregroundColorRGB() {
      return this._cachedFg === null && (this.options.foregroundColor ? this._cachedFg = z3.toColor(this.options.foregroundColor) : this._cachedFg = void 0), this._cachedFg;
    }
    dispose() {
      this._onDispose.fire(), super.dispose();
    }
  };
  var Sc = 1e3;
  var In2 = class {
    constructor(t3, e3 = Sc) {
      this._renderCallback = t3;
      this._debounceThresholdMS = e3;
      this._lastRefreshMs = 0;
      this._additionalRefreshRequested = false;
    }
    dispose() {
      this._refreshTimeoutID && clearTimeout(this._refreshTimeoutID);
    }
    refresh(t3, e3, i3) {
      this._rowCount = i3, t3 = t3 !== void 0 ? t3 : 0, e3 = e3 !== void 0 ? e3 : this._rowCount - 1, this._rowStart = this._rowStart !== void 0 ? Math.min(this._rowStart, t3) : t3, this._rowEnd = this._rowEnd !== void 0 ? Math.max(this._rowEnd, e3) : e3;
      let r3 = performance.now();
      if (r3 - this._lastRefreshMs >= this._debounceThresholdMS) this._lastRefreshMs = r3, this._innerRefresh();
      else if (!this._additionalRefreshRequested) {
        let n2 = r3 - this._lastRefreshMs, o5 = this._debounceThresholdMS - n2;
        this._additionalRefreshRequested = true, this._refreshTimeoutID = window.setTimeout(() => {
          this._lastRefreshMs = performance.now(), this._innerRefresh(), this._additionalRefreshRequested = false, this._refreshTimeoutID = void 0;
        }, o5);
      }
    }
    _innerRefresh() {
      if (this._rowStart === void 0 || this._rowEnd === void 0 || this._rowCount === void 0) return;
      let t3 = Math.max(this._rowStart, 0), e3 = Math.min(this._rowEnd, this._rowCount - 1);
      this._rowStart = void 0, this._rowEnd = void 0, this._renderCallback(t3, e3);
    }
  };
  var xl = 20;
  var wl = false;
  var Tt2 = class extends D4 {
    constructor(e3, i3, r3, n2) {
      super();
      this._terminal = e3;
      this._coreBrowserService = r3;
      this._renderService = n2;
      this._rowColumns = /* @__PURE__ */ new WeakMap();
      this._liveRegionLineCount = 0;
      this._charsToConsume = [];
      this._charsToAnnounce = "";
      let o5 = this._coreBrowserService.mainDocument;
      this._accessibilityContainer = o5.createElement("div"), this._accessibilityContainer.classList.add("xterm-accessibility"), this._rowContainer = o5.createElement("div"), this._rowContainer.setAttribute("role", "list"), this._rowContainer.classList.add("xterm-accessibility-tree"), this._rowElements = [];
      for (let l3 = 0; l3 < this._terminal.rows; l3++) this._rowElements[l3] = this._createAccessibilityTreeNode(), this._rowContainer.appendChild(this._rowElements[l3]);
      if (this._topBoundaryFocusListener = (l3) => this._handleBoundaryFocus(l3, 0), this._bottomBoundaryFocusListener = (l3) => this._handleBoundaryFocus(l3, 1), this._rowElements[0].addEventListener("focus", this._topBoundaryFocusListener), this._rowElements[this._rowElements.length - 1].addEventListener("focus", this._bottomBoundaryFocusListener), this._accessibilityContainer.appendChild(this._rowContainer), this._liveRegion = o5.createElement("div"), this._liveRegion.classList.add("live-region"), this._liveRegion.setAttribute("aria-live", "assertive"), this._accessibilityContainer.appendChild(this._liveRegion), this._liveRegionDebouncer = this._register(new In2(this._renderRows.bind(this))), !this._terminal.element) throw new Error("Cannot enable accessibility before Terminal.open");
      wl ? (this._accessibilityContainer.classList.add("debug"), this._rowContainer.classList.add("debug"), this._debugRootContainer = o5.createElement("div"), this._debugRootContainer.classList.add("xterm"), this._debugRootContainer.appendChild(o5.createTextNode("------start a11y------")), this._debugRootContainer.appendChild(this._accessibilityContainer), this._debugRootContainer.appendChild(o5.createTextNode("------end a11y------")), this._terminal.element.insertAdjacentElement("afterend", this._debugRootContainer)) : this._terminal.element.insertAdjacentElement("afterbegin", this._accessibilityContainer), this._register(this._terminal.onResize((l3) => this._handleResize(l3.rows))), this._register(this._terminal.onRender((l3) => this._refreshRows(l3.start, l3.end))), this._register(this._terminal.onScroll(() => this._refreshRows())), this._register(this._terminal.onA11yChar((l3) => this._handleChar(l3))), this._register(this._terminal.onLineFeed(() => this._handleChar(`
`))), this._register(this._terminal.onA11yTab((l3) => this._handleTab(l3))), this._register(this._terminal.onKey((l3) => this._handleKey(l3.key))), this._register(this._terminal.onBlur(() => this._clearLiveRegion())), this._register(this._renderService.onDimensionsChange(() => this._refreshRowsDimensions())), this._register(L2(o5, "selectionchange", () => this._handleSelectionChange())), this._register(this._coreBrowserService.onDprChange(() => this._refreshRowsDimensions())), this._refreshRowsDimensions(), this._refreshRows(), this._register(C3(() => {
        wl ? this._debugRootContainer.remove() : this._accessibilityContainer.remove(), this._rowElements.length = 0;
      }));
    }
    _handleTab(e3) {
      for (let i3 = 0; i3 < e3; i3++) this._handleChar(" ");
    }
    _handleChar(e3) {
      this._liveRegionLineCount < xl + 1 && (this._charsToConsume.length > 0 ? this._charsToConsume.shift() !== e3 && (this._charsToAnnounce += e3) : this._charsToAnnounce += e3, e3 === `
` && (this._liveRegionLineCount++, this._liveRegionLineCount === xl + 1 && (this._liveRegion.textContent += _i.get())));
    }
    _clearLiveRegion() {
      this._liveRegion.textContent = "", this._liveRegionLineCount = 0;
    }
    _handleKey(e3) {
      this._clearLiveRegion(), /\p{Control}/u.test(e3) || this._charsToConsume.push(e3);
    }
    _refreshRows(e3, i3) {
      this._liveRegionDebouncer.refresh(e3, i3, this._terminal.rows);
    }
    _renderRows(e3, i3) {
      let r3 = this._terminal.buffer, n2 = r3.lines.length.toString();
      for (let o5 = e3; o5 <= i3; o5++) {
        let l3 = r3.lines.get(r3.ydisp + o5), a7 = [], u3 = l3?.translateToString(true, void 0, void 0, a7) || "", h4 = (r3.ydisp + o5 + 1).toString(), c3 = this._rowElements[o5];
        c3 && (u3.length === 0 ? (c3.textContent = "\xA0", this._rowColumns.set(c3, [0, 1])) : (c3.textContent = u3, this._rowColumns.set(c3, a7)), c3.setAttribute("aria-posinset", h4), c3.setAttribute("aria-setsize", n2), this._alignRowWidth(c3));
      }
      this._announceCharacters();
    }
    _announceCharacters() {
      this._charsToAnnounce.length !== 0 && (this._liveRegion.textContent += this._charsToAnnounce, this._charsToAnnounce = "");
    }
    _handleBoundaryFocus(e3, i3) {
      let r3 = e3.target, n2 = this._rowElements[i3 === 0 ? 1 : this._rowElements.length - 2], o5 = r3.getAttribute("aria-posinset"), l3 = i3 === 0 ? "1" : `${this._terminal.buffer.lines.length}`;
      if (o5 === l3 || e3.relatedTarget !== n2) return;
      let a7, u3;
      if (i3 === 0 ? (a7 = r3, u3 = this._rowElements.pop(), this._rowContainer.removeChild(u3)) : (a7 = this._rowElements.shift(), u3 = r3, this._rowContainer.removeChild(a7)), a7.removeEventListener("focus", this._topBoundaryFocusListener), u3.removeEventListener("focus", this._bottomBoundaryFocusListener), i3 === 0) {
        let h4 = this._createAccessibilityTreeNode();
        this._rowElements.unshift(h4), this._rowContainer.insertAdjacentElement("afterbegin", h4);
      } else {
        let h4 = this._createAccessibilityTreeNode();
        this._rowElements.push(h4), this._rowContainer.appendChild(h4);
      }
      this._rowElements[0].addEventListener("focus", this._topBoundaryFocusListener), this._rowElements[this._rowElements.length - 1].addEventListener("focus", this._bottomBoundaryFocusListener), this._terminal.scrollLines(i3 === 0 ? -1 : 1), this._rowElements[i3 === 0 ? 1 : this._rowElements.length - 2].focus(), e3.preventDefault(), e3.stopImmediatePropagation();
    }
    _handleSelectionChange() {
      if (this._rowElements.length === 0) return;
      let e3 = this._coreBrowserService.mainDocument.getSelection();
      if (!e3) return;
      if (e3.isCollapsed) {
        this._rowContainer.contains(e3.anchorNode) && this._terminal.clearSelection();
        return;
      }
      if (!e3.anchorNode || !e3.focusNode) {
        console.error("anchorNode and/or focusNode are null");
        return;
      }
      let i3 = { node: e3.anchorNode, offset: e3.anchorOffset }, r3 = { node: e3.focusNode, offset: e3.focusOffset };
      if ((i3.node.compareDocumentPosition(r3.node) & Node.DOCUMENT_POSITION_PRECEDING || i3.node === r3.node && i3.offset > r3.offset) && ([i3, r3] = [r3, i3]), i3.node.compareDocumentPosition(this._rowElements[0]) & (Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_FOLLOWING) && (i3 = { node: this._rowElements[0].childNodes[0], offset: 0 }), !this._rowContainer.contains(i3.node)) return;
      let n2 = this._rowElements.slice(-1)[0];
      if (r3.node.compareDocumentPosition(n2) & (Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_PRECEDING) && (r3 = { node: n2, offset: n2.textContent?.length ?? 0 }), !this._rowContainer.contains(r3.node)) return;
      let o5 = ({ node: u3, offset: h4 }) => {
        let c3 = u3 instanceof Text ? u3.parentNode : u3, d2 = parseInt(c3?.getAttribute("aria-posinset"), 10) - 1;
        if (isNaN(d2)) return console.warn("row is invalid. Race condition?"), null;
        let _5 = this._rowColumns.get(c3);
        if (!_5) return console.warn("columns is null. Race condition?"), null;
        let p3 = h4 < _5.length ? _5[h4] : _5.slice(-1)[0] + 1;
        return p3 >= this._terminal.cols && (++d2, p3 = 0), { row: d2, column: p3 };
      }, l3 = o5(i3), a7 = o5(r3);
      if (!(!l3 || !a7)) {
        if (l3.row > a7.row || l3.row === a7.row && l3.column >= a7.column) throw new Error("invalid range");
        this._terminal.select(l3.column, l3.row, (a7.row - l3.row) * this._terminal.cols - l3.column + a7.column);
      }
    }
    _handleResize(e3) {
      this._rowElements[this._rowElements.length - 1].removeEventListener("focus", this._bottomBoundaryFocusListener);
      for (let i3 = this._rowContainer.children.length; i3 < this._terminal.rows; i3++) this._rowElements[i3] = this._createAccessibilityTreeNode(), this._rowContainer.appendChild(this._rowElements[i3]);
      for (; this._rowElements.length > e3; ) this._rowContainer.removeChild(this._rowElements.pop());
      this._rowElements[this._rowElements.length - 1].addEventListener("focus", this._bottomBoundaryFocusListener), this._refreshRowsDimensions();
    }
    _createAccessibilityTreeNode() {
      let e3 = this._coreBrowserService.mainDocument.createElement("div");
      return e3.setAttribute("role", "listitem"), e3.tabIndex = -1, this._refreshRowDimensions(e3), e3;
    }
    _refreshRowsDimensions() {
      if (this._renderService.dimensions.css.cell.height) {
        Object.assign(this._accessibilityContainer.style, { width: `${this._renderService.dimensions.css.canvas.width}px`, fontSize: `${this._terminal.options.fontSize}px` }), this._rowElements.length !== this._terminal.rows && this._handleResize(this._terminal.rows);
        for (let e3 = 0; e3 < this._terminal.rows; e3++) this._refreshRowDimensions(this._rowElements[e3]), this._alignRowWidth(this._rowElements[e3]);
      }
    }
    _refreshRowDimensions(e3) {
      e3.style.height = `${this._renderService.dimensions.css.cell.height}px`;
    }
    _alignRowWidth(e3) {
      e3.style.transform = "";
      let i3 = e3.getBoundingClientRect().width, r3 = this._rowColumns.get(e3)?.slice(-1)?.[0];
      if (!r3) return;
      let n2 = r3 * this._renderService.dimensions.css.cell.width;
      e3.style.transform = `scaleX(${n2 / i3})`;
    }
  };
  Tt2 = M([S2(1, xt2), S2(2, ae), S2(3, ce2)], Tt2);
  var hi = class extends D4 {
    constructor(e3, i3, r3, n2, o5) {
      super();
      this._element = e3;
      this._mouseService = i3;
      this._renderService = r3;
      this._bufferService = n2;
      this._linkProviderService = o5;
      this._linkCacheDisposables = [];
      this._isMouseOut = true;
      this._wasResized = false;
      this._activeLine = -1;
      this._onShowLinkUnderline = this._register(new v3());
      this.onShowLinkUnderline = this._onShowLinkUnderline.event;
      this._onHideLinkUnderline = this._register(new v3());
      this.onHideLinkUnderline = this._onHideLinkUnderline.event;
      this._register(C3(() => {
        Ne2(this._linkCacheDisposables), this._linkCacheDisposables.length = 0, this._lastMouseEvent = void 0, this._activeProviderReplies?.clear();
      })), this._register(this._bufferService.onResize(() => {
        this._clearCurrentLink(), this._wasResized = true;
      })), this._register(L2(this._element, "mouseleave", () => {
        this._isMouseOut = true, this._clearCurrentLink();
      })), this._register(L2(this._element, "mousemove", this._handleMouseMove.bind(this))), this._register(L2(this._element, "mousedown", this._handleMouseDown.bind(this))), this._register(L2(this._element, "mouseup", this._handleMouseUp.bind(this)));
    }
    get currentLink() {
      return this._currentLink;
    }
    _handleMouseMove(e3) {
      this._lastMouseEvent = e3;
      let i3 = this._positionFromMouseEvent(e3, this._element, this._mouseService);
      if (!i3) return;
      this._isMouseOut = false;
      let r3 = e3.composedPath();
      for (let n2 = 0; n2 < r3.length; n2++) {
        let o5 = r3[n2];
        if (o5.classList.contains("xterm")) break;
        if (o5.classList.contains("xterm-hover")) return;
      }
      (!this._lastBufferCell || i3.x !== this._lastBufferCell.x || i3.y !== this._lastBufferCell.y) && (this._handleHover(i3), this._lastBufferCell = i3);
    }
    _handleHover(e3) {
      if (this._activeLine !== e3.y || this._wasResized) {
        this._clearCurrentLink(), this._askForLink(e3, false), this._wasResized = false;
        return;
      }
      this._currentLink && this._linkAtPosition(this._currentLink.link, e3) || (this._clearCurrentLink(), this._askForLink(e3, true));
    }
    _askForLink(e3, i3) {
      (!this._activeProviderReplies || !i3) && (this._activeProviderReplies?.forEach((n2) => {
        n2?.forEach((o5) => {
          o5.link.dispose && o5.link.dispose();
        });
      }), this._activeProviderReplies = /* @__PURE__ */ new Map(), this._activeLine = e3.y);
      let r3 = false;
      for (let [n2, o5] of this._linkProviderService.linkProviders.entries()) i3 ? this._activeProviderReplies?.get(n2) && (r3 = this._checkLinkProviderResult(n2, e3, r3)) : o5.provideLinks(e3.y, (l3) => {
        if (this._isMouseOut) return;
        let a7 = l3?.map((u3) => ({ link: u3 }));
        this._activeProviderReplies?.set(n2, a7), r3 = this._checkLinkProviderResult(n2, e3, r3), this._activeProviderReplies?.size === this._linkProviderService.linkProviders.length && this._removeIntersectingLinks(e3.y, this._activeProviderReplies);
      });
    }
    _removeIntersectingLinks(e3, i3) {
      let r3 = /* @__PURE__ */ new Set();
      for (let n2 = 0; n2 < i3.size; n2++) {
        let o5 = i3.get(n2);
        if (o5) for (let l3 = 0; l3 < o5.length; l3++) {
          let a7 = o5[l3], u3 = a7.link.range.start.y < e3 ? 0 : a7.link.range.start.x, h4 = a7.link.range.end.y > e3 ? this._bufferService.cols : a7.link.range.end.x;
          for (let c3 = u3; c3 <= h4; c3++) {
            if (r3.has(c3)) {
              o5.splice(l3--, 1);
              break;
            }
            r3.add(c3);
          }
        }
      }
    }
    _checkLinkProviderResult(e3, i3, r3) {
      if (!this._activeProviderReplies) return r3;
      let n2 = this._activeProviderReplies.get(e3), o5 = false;
      for (let l3 = 0; l3 < e3; l3++) (!this._activeProviderReplies.has(l3) || this._activeProviderReplies.get(l3)) && (o5 = true);
      if (!o5 && n2) {
        let l3 = n2.find((a7) => this._linkAtPosition(a7.link, i3));
        l3 && (r3 = true, this._handleNewLink(l3));
      }
      if (this._activeProviderReplies.size === this._linkProviderService.linkProviders.length && !r3) for (let l3 = 0; l3 < this._activeProviderReplies.size; l3++) {
        let a7 = this._activeProviderReplies.get(l3)?.find((u3) => this._linkAtPosition(u3.link, i3));
        if (a7) {
          r3 = true, this._handleNewLink(a7);
          break;
        }
      }
      return r3;
    }
    _handleMouseDown() {
      this._mouseDownLink = this._currentLink;
    }
    _handleMouseUp(e3) {
      if (!this._currentLink) return;
      let i3 = this._positionFromMouseEvent(e3, this._element, this._mouseService);
      i3 && this._mouseDownLink && Ec(this._mouseDownLink.link, this._currentLink.link) && this._linkAtPosition(this._currentLink.link, i3) && this._currentLink.link.activate(e3, this._currentLink.link.text);
    }
    _clearCurrentLink(e3, i3) {
      !this._currentLink || !this._lastMouseEvent || (!e3 || !i3 || this._currentLink.link.range.start.y >= e3 && this._currentLink.link.range.end.y <= i3) && (this._linkLeave(this._element, this._currentLink.link, this._lastMouseEvent), this._currentLink = void 0, Ne2(this._linkCacheDisposables), this._linkCacheDisposables.length = 0);
    }
    _handleNewLink(e3) {
      if (!this._lastMouseEvent) return;
      let i3 = this._positionFromMouseEvent(this._lastMouseEvent, this._element, this._mouseService);
      i3 && this._linkAtPosition(e3.link, i3) && (this._currentLink = e3, this._currentLink.state = { decorations: { underline: e3.link.decorations === void 0 ? true : e3.link.decorations.underline, pointerCursor: e3.link.decorations === void 0 ? true : e3.link.decorations.pointerCursor }, isHovered: true }, this._linkHover(this._element, e3.link, this._lastMouseEvent), e3.link.decorations = {}, Object.defineProperties(e3.link.decorations, { pointerCursor: { get: () => this._currentLink?.state?.decorations.pointerCursor, set: (r3) => {
        this._currentLink?.state && this._currentLink.state.decorations.pointerCursor !== r3 && (this._currentLink.state.decorations.pointerCursor = r3, this._currentLink.state.isHovered && this._element.classList.toggle("xterm-cursor-pointer", r3));
      } }, underline: { get: () => this._currentLink?.state?.decorations.underline, set: (r3) => {
        this._currentLink?.state && this._currentLink?.state?.decorations.underline !== r3 && (this._currentLink.state.decorations.underline = r3, this._currentLink.state.isHovered && this._fireUnderlineEvent(e3.link, r3));
      } } }), this._linkCacheDisposables.push(this._renderService.onRenderedViewportChange((r3) => {
        if (!this._currentLink) return;
        let n2 = r3.start === 0 ? 0 : r3.start + 1 + this._bufferService.buffer.ydisp, o5 = this._bufferService.buffer.ydisp + 1 + r3.end;
        if (this._currentLink.link.range.start.y >= n2 && this._currentLink.link.range.end.y <= o5 && (this._clearCurrentLink(n2, o5), this._lastMouseEvent)) {
          let l3 = this._positionFromMouseEvent(this._lastMouseEvent, this._element, this._mouseService);
          l3 && this._askForLink(l3, false);
        }
      })));
    }
    _linkHover(e3, i3, r3) {
      this._currentLink?.state && (this._currentLink.state.isHovered = true, this._currentLink.state.decorations.underline && this._fireUnderlineEvent(i3, true), this._currentLink.state.decorations.pointerCursor && e3.classList.add("xterm-cursor-pointer")), i3.hover && i3.hover(r3, i3.text);
    }
    _fireUnderlineEvent(e3, i3) {
      let r3 = e3.range, n2 = this._bufferService.buffer.ydisp, o5 = this._createLinkUnderlineEvent(r3.start.x - 1, r3.start.y - n2 - 1, r3.end.x, r3.end.y - n2 - 1, void 0);
      (i3 ? this._onShowLinkUnderline : this._onHideLinkUnderline).fire(o5);
    }
    _linkLeave(e3, i3, r3) {
      this._currentLink?.state && (this._currentLink.state.isHovered = false, this._currentLink.state.decorations.underline && this._fireUnderlineEvent(i3, false), this._currentLink.state.decorations.pointerCursor && e3.classList.remove("xterm-cursor-pointer")), i3.leave && i3.leave(r3, i3.text);
    }
    _linkAtPosition(e3, i3) {
      let r3 = e3.range.start.y * this._bufferService.cols + e3.range.start.x, n2 = e3.range.end.y * this._bufferService.cols + e3.range.end.x, o5 = i3.y * this._bufferService.cols + i3.x;
      return r3 <= o5 && o5 <= n2;
    }
    _positionFromMouseEvent(e3, i3, r3) {
      let n2 = r3.getCoords(e3, i3, this._bufferService.cols, this._bufferService.rows);
      if (n2) return { x: n2[0], y: n2[1] + this._bufferService.buffer.ydisp };
    }
    _createLinkUnderlineEvent(e3, i3, r3, n2, o5) {
      return { x1: e3, y1: i3, x2: r3, y2: n2, cols: this._bufferService.cols, fg: o5 };
    }
  };
  hi = M([S2(1, Dt2), S2(2, ce2), S2(3, F2), S2(4, lr2)], hi);
  function Ec(s17, t3) {
    return s17.text === t3.text && s17.range.start.x === t3.range.start.x && s17.range.start.y === t3.range.start.y && s17.range.end.x === t3.range.end.x && s17.range.end.y === t3.range.end.y;
  }
  var yn2 = class extends Sn2 {
    constructor(e3 = {}) {
      super(e3);
      this._linkifier = this._register(new ye());
      this.browser = tn2;
      this._keyDownHandled = false;
      this._keyDownSeen = false;
      this._keyPressHandled = false;
      this._unprocessedDeadKey = false;
      this._accessibilityManager = this._register(new ye());
      this._onCursorMove = this._register(new v3());
      this.onCursorMove = this._onCursorMove.event;
      this._onKey = this._register(new v3());
      this.onKey = this._onKey.event;
      this._onRender = this._register(new v3());
      this.onRender = this._onRender.event;
      this._onSelectionChange = this._register(new v3());
      this.onSelectionChange = this._onSelectionChange.event;
      this._onTitleChange = this._register(new v3());
      this.onTitleChange = this._onTitleChange.event;
      this._onBell = this._register(new v3());
      this.onBell = this._onBell.event;
      this._onFocus = this._register(new v3());
      this._onBlur = this._register(new v3());
      this._onA11yCharEmitter = this._register(new v3());
      this._onA11yTabEmitter = this._register(new v3());
      this._onWillOpen = this._register(new v3());
      this._setup(), this._decorationService = this._instantiationService.createInstance(Tn2), this._instantiationService.setService(Be2, this._decorationService), this._linkProviderService = this._instantiationService.createInstance(Qr), this._instantiationService.setService(lr2, this._linkProviderService), this._linkProviderService.registerLinkProvider(this._instantiationService.createInstance(wt2)), this._register(this._inputHandler.onRequestBell(() => this._onBell.fire())), this._register(this._inputHandler.onRequestRefreshRows((i3) => this.refresh(i3?.start ?? 0, i3?.end ?? this.rows - 1))), this._register(this._inputHandler.onRequestSendFocus(() => this._reportFocus())), this._register(this._inputHandler.onRequestReset(() => this.reset())), this._register(this._inputHandler.onRequestWindowsOptionsReport((i3) => this._reportWindowsOptions(i3))), this._register(this._inputHandler.onColor((i3) => this._handleColorEvent(i3))), this._register($2.forward(this._inputHandler.onCursorMove, this._onCursorMove)), this._register($2.forward(this._inputHandler.onTitleChange, this._onTitleChange)), this._register($2.forward(this._inputHandler.onA11yChar, this._onA11yCharEmitter)), this._register($2.forward(this._inputHandler.onA11yTab, this._onA11yTabEmitter)), this._register(this._bufferService.onResize((i3) => this._afterResize(i3.cols, i3.rows))), this._register(C3(() => {
        this._customKeyEventHandler = void 0, this.element?.parentNode?.removeChild(this.element);
      }));
    }
    get linkifier() {
      return this._linkifier.value;
    }
    get onFocus() {
      return this._onFocus.event;
    }
    get onBlur() {
      return this._onBlur.event;
    }
    get onA11yChar() {
      return this._onA11yCharEmitter.event;
    }
    get onA11yTab() {
      return this._onA11yTabEmitter.event;
    }
    get onWillOpen() {
      return this._onWillOpen.event;
    }
    _handleColorEvent(e3) {
      if (this._themeService) for (let i3 of e3) {
        let r3, n2 = "";
        switch (i3.index) {
          case 256:
            r3 = "foreground", n2 = "10";
            break;
          case 257:
            r3 = "background", n2 = "11";
            break;
          case 258:
            r3 = "cursor", n2 = "12";
            break;
          default:
            r3 = "ansi", n2 = "4;" + i3.index;
        }
        switch (i3.type) {
          case 0:
            let o5 = U.toColorRGB(r3 === "ansi" ? this._themeService.colors.ansi[i3.index] : this._themeService.colors[r3]);
            this.coreService.triggerDataEvent(`${b.ESC}]${n2};${ml(o5)}${fs.ST}`);
            break;
          case 1:
            if (r3 === "ansi") this._themeService.modifyColors((l3) => l3.ansi[i3.index] = j3.toColor(...i3.color));
            else {
              let l3 = r3;
              this._themeService.modifyColors((a7) => a7[l3] = j3.toColor(...i3.color));
            }
            break;
          case 2:
            this._themeService.restoreColor(i3.index);
            break;
        }
      }
    }
    _setup() {
      super._setup(), this._customKeyEventHandler = void 0;
    }
    get buffer() {
      return this.buffers.active;
    }
    focus() {
      this.textarea && this.textarea.focus({ preventScroll: true });
    }
    _handleScreenReaderModeOptionChange(e3) {
      e3 ? !this._accessibilityManager.value && this._renderService && (this._accessibilityManager.value = this._instantiationService.createInstance(Tt2, this)) : this._accessibilityManager.clear();
    }
    _handleTextAreaFocus(e3) {
      this.coreService.decPrivateModes.sendFocus && this.coreService.triggerDataEvent(b.ESC + "[I"), this.element.classList.add("focus"), this._showCursor(), this._onFocus.fire();
    }
    blur() {
      return this.textarea?.blur();
    }
    _handleTextAreaBlur() {
      this.textarea.value = "", this.refresh(this.buffer.y, this.buffer.y), this.coreService.decPrivateModes.sendFocus && this.coreService.triggerDataEvent(b.ESC + "[O"), this.element.classList.remove("focus"), this._onBlur.fire();
    }
    _syncTextArea() {
      if (!this.textarea || !this.buffer.isCursorInViewport || this._compositionHelper.isComposing || !this._renderService) return;
      let e3 = this.buffer.ybase + this.buffer.y, i3 = this.buffer.lines.get(e3);
      if (!i3) return;
      let r3 = Math.min(this.buffer.x, this.cols - 1), n2 = this._renderService.dimensions.css.cell.height, o5 = i3.getWidth(r3), l3 = this._renderService.dimensions.css.cell.width * o5, a7 = this.buffer.y * this._renderService.dimensions.css.cell.height, u3 = r3 * this._renderService.dimensions.css.cell.width;
      this.textarea.style.left = u3 + "px", this.textarea.style.top = a7 + "px", this.textarea.style.width = l3 + "px", this.textarea.style.height = n2 + "px", this.textarea.style.lineHeight = n2 + "px", this.textarea.style.zIndex = "-5";
    }
    _initGlobal() {
      this._bindKeys(), this._register(L2(this.element, "copy", (i3) => {
        this.hasSelection() && Vs(i3, this._selectionService);
      }));
      let e3 = (i3) => qs(i3, this.textarea, this.coreService, this.optionsService);
      this._register(L2(this.textarea, "paste", e3)), this._register(L2(this.element, "paste", e3)), Ss ? this._register(L2(this.element, "mousedown", (i3) => {
        i3.button === 2 && Pn2(i3, this.textarea, this.screenElement, this._selectionService, this.options.rightClickSelectsWord);
      })) : this._register(L2(this.element, "contextmenu", (i3) => {
        Pn2(i3, this.textarea, this.screenElement, this._selectionService, this.options.rightClickSelectsWord);
      })), Bi && this._register(L2(this.element, "auxclick", (i3) => {
        i3.button === 1 && Mn2(i3, this.textarea, this.screenElement);
      }));
    }
    _bindKeys() {
      this._register(L2(this.textarea, "keyup", (e3) => this._keyUp(e3), true)), this._register(L2(this.textarea, "keydown", (e3) => this._keyDown(e3), true)), this._register(L2(this.textarea, "keypress", (e3) => this._keyPress(e3), true)), this._register(L2(this.textarea, "compositionstart", () => this._compositionHelper.compositionstart())), this._register(L2(this.textarea, "compositionupdate", (e3) => this._compositionHelper.compositionupdate(e3))), this._register(L2(this.textarea, "compositionend", () => this._compositionHelper.compositionend())), this._register(L2(this.textarea, "input", (e3) => this._inputEvent(e3), true)), this._register(this.onRender(() => this._compositionHelper.updateCompositionElements()));
    }
    open(e3) {
      if (!e3) throw new Error("Terminal requires a parent element.");
      if (e3.isConnected || this._logService.debug("Terminal.open was called on an element that was not attached to the DOM"), this.element?.ownerDocument.defaultView && this._coreBrowserService) {
        this.element.ownerDocument.defaultView !== this._coreBrowserService.window && (this._coreBrowserService.window = this.element.ownerDocument.defaultView);
        return;
      }
      this._document = e3.ownerDocument, this.options.documentOverride && this.options.documentOverride instanceof Document && (this._document = this.optionsService.rawOptions.documentOverride), this.element = this._document.createElement("div"), this.element.dir = "ltr", this.element.classList.add("terminal"), this.element.classList.add("xterm"), e3.appendChild(this.element);
      let i3 = this._document.createDocumentFragment();
      this._viewportElement = this._document.createElement("div"), this._viewportElement.classList.add("xterm-viewport"), i3.appendChild(this._viewportElement), this.screenElement = this._document.createElement("div"), this.screenElement.classList.add("xterm-screen"), this._register(L2(this.screenElement, "mousemove", (o5) => this.updateCursorStyle(o5))), this._helperContainer = this._document.createElement("div"), this._helperContainer.classList.add("xterm-helpers"), this.screenElement.appendChild(this._helperContainer), i3.appendChild(this.screenElement);
      let r3 = this.textarea = this._document.createElement("textarea");
      this.textarea.classList.add("xterm-helper-textarea"), this.textarea.setAttribute("aria-label", mi.get()), Ts || this.textarea.setAttribute("aria-multiline", "false"), this.textarea.setAttribute("autocorrect", "off"), this.textarea.setAttribute("autocapitalize", "off"), this.textarea.setAttribute("spellcheck", "false"), this.textarea.tabIndex = 0, this._register(this.optionsService.onSpecificOptionChange("disableStdin", () => r3.readOnly = this.optionsService.rawOptions.disableStdin)), this.textarea.readOnly = this.optionsService.rawOptions.disableStdin, this._coreBrowserService = this._register(this._instantiationService.createInstance(Jr, this.textarea, e3.ownerDocument.defaultView ?? window, this._document ?? typeof window < "u" ? window.document : null)), this._instantiationService.setService(ae, this._coreBrowserService), this._register(L2(this.textarea, "focus", (o5) => this._handleTextAreaFocus(o5))), this._register(L2(this.textarea, "blur", () => this._handleTextAreaBlur())), this._helperContainer.appendChild(this.textarea), this._charSizeService = this._instantiationService.createInstance(jt2, this._document, this._helperContainer), this._instantiationService.setService(nt2, this._charSizeService), this._themeService = this._instantiationService.createInstance(ti), this._instantiationService.setService(Re2, this._themeService), this._characterJoinerService = this._instantiationService.createInstance(ct2), this._instantiationService.setService(or2, this._characterJoinerService), this._renderService = this._register(this._instantiationService.createInstance(Qt2, this.rows, this.screenElement)), this._instantiationService.setService(ce2, this._renderService), this._register(this._renderService.onRenderedViewportChange((o5) => this._onRender.fire(o5))), this.onResize((o5) => this._renderService.resize(o5.cols, o5.rows)), this._compositionView = this._document.createElement("div"), this._compositionView.classList.add("composition-view"), this._compositionHelper = this._instantiationService.createInstance($t2, this.textarea, this._compositionView), this._helperContainer.appendChild(this._compositionView), this._mouseService = this._instantiationService.createInstance(Xt2), this._instantiationService.setService(Dt2, this._mouseService);
      let n2 = this._linkifier.value = this._register(this._instantiationService.createInstance(hi, this.screenElement));
      this.element.appendChild(i3);
      try {
        this._onWillOpen.fire(this.element);
      } catch {
      }
      this._renderService.hasRenderer() || this._renderService.setRenderer(this._createRenderer()), this._register(this.onCursorMove(() => {
        this._renderService.handleCursorMove(), this._syncTextArea();
      })), this._register(this.onResize(() => this._renderService.handleResize(this.cols, this.rows))), this._register(this.onBlur(() => this._renderService.handleBlur())), this._register(this.onFocus(() => this._renderService.handleFocus())), this._viewport = this._register(this._instantiationService.createInstance(zt2, this.element, this.screenElement)), this._register(this._viewport.onRequestScrollLines((o5) => {
        super.scrollLines(o5, false), this.refresh(0, this.rows - 1);
      })), this._selectionService = this._register(this._instantiationService.createInstance(ei, this.element, this.screenElement, n2)), this._instantiationService.setService(Qs, this._selectionService), this._register(this._selectionService.onRequestScrollLines((o5) => this.scrollLines(o5.amount, o5.suppressScrollEvent))), this._register(this._selectionService.onSelectionChange(() => this._onSelectionChange.fire())), this._register(this._selectionService.onRequestRedraw((o5) => this._renderService.handleSelectionChanged(o5.start, o5.end, o5.columnSelectMode))), this._register(this._selectionService.onLinuxMouseSelection((o5) => {
        this.textarea.value = o5, this.textarea.focus(), this.textarea.select();
      })), this._register($2.any(this._onScroll.event, this._inputHandler.onScroll)(() => {
        this._selectionService.refresh(), this._viewport?.queueSync();
      })), this._register(this._instantiationService.createInstance(Gt2, this.screenElement)), this._register(L2(this.element, "mousedown", (o5) => this._selectionService.handleMouseDown(o5))), this.coreMouseService.areMouseEventsActive ? (this._selectionService.disable(), this.element.classList.add("enable-mouse-events")) : this._selectionService.enable(), this.options.screenReaderMode && (this._accessibilityManager.value = this._instantiationService.createInstance(Tt2, this)), this._register(this.optionsService.onSpecificOptionChange("screenReaderMode", (o5) => this._handleScreenReaderModeOptionChange(o5))), this.options.overviewRuler.width && (this._overviewRulerRenderer = this._register(this._instantiationService.createInstance(bt2, this._viewportElement, this.screenElement))), this.optionsService.onSpecificOptionChange("overviewRuler", (o5) => {
        !this._overviewRulerRenderer && o5 && this._viewportElement && this.screenElement && (this._overviewRulerRenderer = this._register(this._instantiationService.createInstance(bt2, this._viewportElement, this.screenElement)));
      }), this._charSizeService.measure(), this.refresh(0, this.rows - 1), this._initGlobal(), this.bindMouse();
    }
    _createRenderer() {
      return this._instantiationService.createInstance(Yt2, this, this._document, this.element, this.screenElement, this._viewportElement, this._helperContainer, this.linkifier);
    }
    bindMouse() {
      let e3 = this, i3 = this.element;
      function r3(l3) {
        let a7 = e3._mouseService.getMouseReportCoords(l3, e3.screenElement);
        if (!a7) return false;
        let u3, h4;
        switch (l3.overrideType || l3.type) {
          case "mousemove":
            h4 = 32, l3.buttons === void 0 ? (u3 = 3, l3.button !== void 0 && (u3 = l3.button < 3 ? l3.button : 3)) : u3 = l3.buttons & 1 ? 0 : l3.buttons & 4 ? 1 : l3.buttons & 2 ? 2 : 3;
            break;
          case "mouseup":
            h4 = 0, u3 = l3.button < 3 ? l3.button : 3;
            break;
          case "mousedown":
            h4 = 1, u3 = l3.button < 3 ? l3.button : 3;
            break;
          case "wheel":
            if (e3._customWheelEventHandler && e3._customWheelEventHandler(l3) === false) return false;
            let c3 = l3.deltaY;
            if (c3 === 0 || e3.coreMouseService.consumeWheelEvent(l3, e3._renderService?.dimensions?.device?.cell?.height, e3._coreBrowserService?.dpr) === 0) return false;
            h4 = c3 < 0 ? 0 : 1, u3 = 4;
            break;
          default:
            return false;
        }
        return h4 === void 0 || u3 === void 0 || u3 > 4 ? false : e3.coreMouseService.triggerMouseEvent({ col: a7.col, row: a7.row, x: a7.x, y: a7.y, button: u3, action: h4, ctrl: l3.ctrlKey, alt: l3.altKey, shift: l3.shiftKey });
      }
      let n2 = { mouseup: null, wheel: null, mousedrag: null, mousemove: null }, o5 = { mouseup: (l3) => (r3(l3), l3.buttons || (this._document.removeEventListener("mouseup", n2.mouseup), n2.mousedrag && this._document.removeEventListener("mousemove", n2.mousedrag)), this.cancel(l3)), wheel: (l3) => (r3(l3), this.cancel(l3, true)), mousedrag: (l3) => {
        l3.buttons && r3(l3);
      }, mousemove: (l3) => {
        l3.buttons || r3(l3);
      } };
      this._register(this.coreMouseService.onProtocolChange((l3) => {
        l3 ? (this.optionsService.rawOptions.logLevel === "debug" && this._logService.debug("Binding to mouse events:", this.coreMouseService.explainEvents(l3)), this.element.classList.add("enable-mouse-events"), this._selectionService.disable()) : (this._logService.debug("Unbinding from mouse events."), this.element.classList.remove("enable-mouse-events"), this._selectionService.enable()), l3 & 8 ? n2.mousemove || (i3.addEventListener("mousemove", o5.mousemove), n2.mousemove = o5.mousemove) : (i3.removeEventListener("mousemove", n2.mousemove), n2.mousemove = null), l3 & 16 ? n2.wheel || (i3.addEventListener("wheel", o5.wheel, { passive: false }), n2.wheel = o5.wheel) : (i3.removeEventListener("wheel", n2.wheel), n2.wheel = null), l3 & 2 ? n2.mouseup || (n2.mouseup = o5.mouseup) : (this._document.removeEventListener("mouseup", n2.mouseup), n2.mouseup = null), l3 & 4 ? n2.mousedrag || (n2.mousedrag = o5.mousedrag) : (this._document.removeEventListener("mousemove", n2.mousedrag), n2.mousedrag = null);
      })), this.coreMouseService.activeProtocol = this.coreMouseService.activeProtocol, this._register(L2(i3, "mousedown", (l3) => {
        if (l3.preventDefault(), this.focus(), !(!this.coreMouseService.areMouseEventsActive || this._selectionService.shouldForceSelection(l3))) return r3(l3), n2.mouseup && this._document.addEventListener("mouseup", n2.mouseup), n2.mousedrag && this._document.addEventListener("mousemove", n2.mousedrag), this.cancel(l3);
      })), this._register(L2(i3, "wheel", (l3) => {
        if (!n2.wheel) {
          if (this._customWheelEventHandler && this._customWheelEventHandler(l3) === false) return false;
          if (!this.buffer.hasScrollback) {
            if (l3.deltaY === 0) return false;
            if (e3.coreMouseService.consumeWheelEvent(l3, e3._renderService?.dimensions?.device?.cell?.height, e3._coreBrowserService?.dpr) === 0) return this.cancel(l3, true);
            let h4 = b.ESC + (this.coreService.decPrivateModes.applicationCursorKeys ? "O" : "[") + (l3.deltaY < 0 ? "A" : "B");
            return this.coreService.triggerDataEvent(h4, true), this.cancel(l3, true);
          }
        }
      }, { passive: false }));
    }
    refresh(e3, i3) {
      this._renderService?.refreshRows(e3, i3);
    }
    updateCursorStyle(e3) {
      this._selectionService?.shouldColumnSelect(e3) ? this.element.classList.add("column-select") : this.element.classList.remove("column-select");
    }
    _showCursor() {
      this.coreService.isCursorInitialized || (this.coreService.isCursorInitialized = true, this.refresh(this.buffer.y, this.buffer.y));
    }
    scrollLines(e3, i3) {
      this._viewport ? this._viewport.scrollLines(e3) : super.scrollLines(e3, i3), this.refresh(0, this.rows - 1);
    }
    scrollPages(e3) {
      this.scrollLines(e3 * (this.rows - 1));
    }
    scrollToTop() {
      this.scrollLines(-this._bufferService.buffer.ydisp);
    }
    scrollToBottom(e3) {
      e3 && this._viewport ? this._viewport.scrollToLine(this.buffer.ybase, true) : this.scrollLines(this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp);
    }
    scrollToLine(e3) {
      let i3 = e3 - this._bufferService.buffer.ydisp;
      i3 !== 0 && this.scrollLines(i3);
    }
    paste(e3) {
      Cn2(e3, this.textarea, this.coreService, this.optionsService);
    }
    attachCustomKeyEventHandler(e3) {
      this._customKeyEventHandler = e3;
    }
    attachCustomWheelEventHandler(e3) {
      this._customWheelEventHandler = e3;
    }
    registerLinkProvider(e3) {
      return this._linkProviderService.registerLinkProvider(e3);
    }
    registerCharacterJoiner(e3) {
      if (!this._characterJoinerService) throw new Error("Terminal must be opened first");
      let i3 = this._characterJoinerService.register(e3);
      return this.refresh(0, this.rows - 1), i3;
    }
    deregisterCharacterJoiner(e3) {
      if (!this._characterJoinerService) throw new Error("Terminal must be opened first");
      this._characterJoinerService.deregister(e3) && this.refresh(0, this.rows - 1);
    }
    get markers() {
      return this.buffer.markers;
    }
    registerMarker(e3) {
      return this.buffer.addMarker(this.buffer.ybase + this.buffer.y + e3);
    }
    registerDecoration(e3) {
      return this._decorationService.registerDecoration(e3);
    }
    hasSelection() {
      return this._selectionService ? this._selectionService.hasSelection : false;
    }
    select(e3, i3, r3) {
      this._selectionService.setSelection(e3, i3, r3);
    }
    getSelection() {
      return this._selectionService ? this._selectionService.selectionText : "";
    }
    getSelectionPosition() {
      if (!(!this._selectionService || !this._selectionService.hasSelection)) return { start: { x: this._selectionService.selectionStart[0], y: this._selectionService.selectionStart[1] }, end: { x: this._selectionService.selectionEnd[0], y: this._selectionService.selectionEnd[1] } };
    }
    clearSelection() {
      this._selectionService?.clearSelection();
    }
    selectAll() {
      this._selectionService?.selectAll();
    }
    selectLines(e3, i3) {
      this._selectionService?.selectLines(e3, i3);
    }
    _keyDown(e3) {
      if (this._keyDownHandled = false, this._keyDownSeen = true, this._customKeyEventHandler && this._customKeyEventHandler(e3) === false) return false;
      let i3 = this.browser.isMac && this.options.macOptionIsMeta && e3.altKey;
      if (!i3 && !this._compositionHelper.keydown(e3)) return this.options.scrollOnUserInput && this.buffer.ybase !== this.buffer.ydisp && this.scrollToBottom(true), false;
      !i3 && (e3.key === "Dead" || e3.key === "AltGraph") && (this._unprocessedDeadKey = true);
      let r3 = Il(e3, this.coreService.decPrivateModes.applicationCursorKeys, this.browser.isMac, this.options.macOptionIsMeta);
      if (this.updateCursorStyle(e3), r3.type === 3 || r3.type === 2) {
        let n2 = this.rows - 1;
        return this.scrollLines(r3.type === 2 ? -n2 : n2), this.cancel(e3, true);
      }
      if (r3.type === 1 && this.selectAll(), this._isThirdLevelShift(this.browser, e3) || (r3.cancel && this.cancel(e3, true), !r3.key) || e3.key && !e3.ctrlKey && !e3.altKey && !e3.metaKey && e3.key.length === 1 && e3.key.charCodeAt(0) >= 65 && e3.key.charCodeAt(0) <= 90) return true;
      if (this._unprocessedDeadKey) return this._unprocessedDeadKey = false, true;
      if ((r3.key === b.ETX || r3.key === b.CR) && (this.textarea.value = ""), this._onKey.fire({ key: r3.key, domEvent: e3 }), this._showCursor(), this.coreService.triggerDataEvent(r3.key, true), !this.optionsService.rawOptions.screenReaderMode || e3.altKey || e3.ctrlKey) return this.cancel(e3, true);
      this._keyDownHandled = true;
    }
    _isThirdLevelShift(e3, i3) {
      let r3 = e3.isMac && !this.options.macOptionIsMeta && i3.altKey && !i3.ctrlKey && !i3.metaKey || e3.isWindows && i3.altKey && i3.ctrlKey && !i3.metaKey || e3.isWindows && i3.getModifierState("AltGraph");
      return i3.type === "keypress" ? r3 : r3 && (!i3.keyCode || i3.keyCode > 47);
    }
    _keyUp(e3) {
      this._keyDownSeen = false, !(this._customKeyEventHandler && this._customKeyEventHandler(e3) === false) && (Tc(e3) || this.focus(), this.updateCursorStyle(e3), this._keyPressHandled = false);
    }
    _keyPress(e3) {
      let i3;
      if (this._keyPressHandled = false, this._keyDownHandled || this._customKeyEventHandler && this._customKeyEventHandler(e3) === false) return false;
      if (this.cancel(e3), e3.charCode) i3 = e3.charCode;
      else if (e3.which === null || e3.which === void 0) i3 = e3.keyCode;
      else if (e3.which !== 0 && e3.charCode !== 0) i3 = e3.which;
      else return false;
      return !i3 || (e3.altKey || e3.ctrlKey || e3.metaKey) && !this._isThirdLevelShift(this.browser, e3) ? false : (i3 = String.fromCharCode(i3), this._onKey.fire({ key: i3, domEvent: e3 }), this._showCursor(), this.coreService.triggerDataEvent(i3, true), this._keyPressHandled = true, this._unprocessedDeadKey = false, true);
    }
    _inputEvent(e3) {
      if (e3.data && e3.inputType === "insertText" && (!e3.composed || !this._keyDownSeen) && !this.optionsService.rawOptions.screenReaderMode) {
        if (this._keyPressHandled) return false;
        this._unprocessedDeadKey = false;
        let i3 = e3.data;
        return this.coreService.triggerDataEvent(i3, true), this.cancel(e3), true;
      }
      return false;
    }
    resize(e3, i3) {
      if (e3 === this.cols && i3 === this.rows) {
        this._charSizeService && !this._charSizeService.hasValidSize && this._charSizeService.measure();
        return;
      }
      super.resize(e3, i3);
    }
    _afterResize(e3, i3) {
      this._charSizeService?.measure();
    }
    clear() {
      if (!(this.buffer.ybase === 0 && this.buffer.y === 0)) {
        this.buffer.clearAllMarkers(), this.buffer.lines.set(0, this.buffer.lines.get(this.buffer.ybase + this.buffer.y)), this.buffer.lines.length = 1, this.buffer.ydisp = 0, this.buffer.ybase = 0, this.buffer.y = 0;
        for (let e3 = 1; e3 < this.rows; e3++) this.buffer.lines.push(this.buffer.getBlankLine(X));
        this._onScroll.fire({ position: this.buffer.ydisp }), this.refresh(0, this.rows - 1);
      }
    }
    reset() {
      this.options.rows = this.rows, this.options.cols = this.cols;
      let e3 = this._customKeyEventHandler;
      this._setup(), super.reset(), this._selectionService?.reset(), this._decorationService.reset(), this._customKeyEventHandler = e3, this.refresh(0, this.rows - 1);
    }
    clearTextureAtlas() {
      this._renderService?.clearTextureAtlas();
    }
    _reportFocus() {
      this.element?.classList.contains("focus") ? this.coreService.triggerDataEvent(b.ESC + "[I") : this.coreService.triggerDataEvent(b.ESC + "[O");
    }
    _reportWindowsOptions(e3) {
      if (this._renderService) switch (e3) {
        case 0:
          let i3 = this._renderService.dimensions.css.canvas.width.toFixed(0), r3 = this._renderService.dimensions.css.canvas.height.toFixed(0);
          this.coreService.triggerDataEvent(`${b.ESC}[4;${r3};${i3}t`);
          break;
        case 1:
          let n2 = this._renderService.dimensions.css.cell.width.toFixed(0), o5 = this._renderService.dimensions.css.cell.height.toFixed(0);
          this.coreService.triggerDataEvent(`${b.ESC}[6;${o5};${n2}t`);
          break;
      }
    }
    cancel(e3, i3) {
      if (!(!this.options.cancelEvents && !i3)) return e3.preventDefault(), e3.stopPropagation(), false;
    }
  };
  function Tc(s17) {
    return s17.keyCode === 16 || s17.keyCode === 17 || s17.keyCode === 18;
  }
  var xn2 = class {
    constructor() {
      this._addons = [];
    }
    dispose() {
      for (let t3 = this._addons.length - 1; t3 >= 0; t3--) this._addons[t3].instance.dispose();
    }
    loadAddon(t3, e3) {
      let i3 = { instance: e3, dispose: e3.dispose, isDisposed: false };
      this._addons.push(i3), e3.dispose = () => this._wrappedAddonDispose(i3), e3.activate(t3);
    }
    _wrappedAddonDispose(t3) {
      if (t3.isDisposed) return;
      let e3 = -1;
      for (let i3 = 0; i3 < this._addons.length; i3++) if (this._addons[i3] === t3) {
        e3 = i3;
        break;
      }
      if (e3 === -1) throw new Error("Could not dispose an addon that has not been loaded");
      t3.isDisposed = true, t3.dispose.apply(t3.instance), this._addons.splice(e3, 1);
    }
  };
  var wn2 = class {
    constructor(t3) {
      this._line = t3;
    }
    get isWrapped() {
      return this._line.isWrapped;
    }
    get length() {
      return this._line.length;
    }
    getCell(t3, e3) {
      if (!(t3 < 0 || t3 >= this._line.length)) return e3 ? (this._line.loadCell(t3, e3), e3) : this._line.loadCell(t3, new q2());
    }
    translateToString(t3, e3, i3) {
      return this._line.translateToString(t3, e3, i3);
    }
  };
  var Ji = class {
    constructor(t3, e3) {
      this._buffer = t3;
      this.type = e3;
    }
    init(t3) {
      return this._buffer = t3, this;
    }
    get cursorY() {
      return this._buffer.y;
    }
    get cursorX() {
      return this._buffer.x;
    }
    get viewportY() {
      return this._buffer.ydisp;
    }
    get baseY() {
      return this._buffer.ybase;
    }
    get length() {
      return this._buffer.lines.length;
    }
    getLine(t3) {
      let e3 = this._buffer.lines.get(t3);
      if (e3) return new wn2(e3);
    }
    getNullCell() {
      return new q2();
    }
  };
  var Dn2 = class extends D4 {
    constructor(e3) {
      super();
      this._core = e3;
      this._onBufferChange = this._register(new v3());
      this.onBufferChange = this._onBufferChange.event;
      this._normal = new Ji(this._core.buffers.normal, "normal"), this._alternate = new Ji(this._core.buffers.alt, "alternate"), this._core.buffers.onBufferActivate(() => this._onBufferChange.fire(this.active));
    }
    get active() {
      if (this._core.buffers.active === this._core.buffers.normal) return this.normal;
      if (this._core.buffers.active === this._core.buffers.alt) return this.alternate;
      throw new Error("Active buffer is neither normal nor alternate");
    }
    get normal() {
      return this._normal.init(this._core.buffers.normal);
    }
    get alternate() {
      return this._alternate.init(this._core.buffers.alt);
    }
  };
  var Rn2 = class {
    constructor(t3) {
      this._core = t3;
    }
    registerCsiHandler(t3, e3) {
      return this._core.registerCsiHandler(t3, (i3) => e3(i3.toArray()));
    }
    addCsiHandler(t3, e3) {
      return this.registerCsiHandler(t3, e3);
    }
    registerDcsHandler(t3, e3) {
      return this._core.registerDcsHandler(t3, (i3, r3) => e3(i3, r3.toArray()));
    }
    addDcsHandler(t3, e3) {
      return this.registerDcsHandler(t3, e3);
    }
    registerEscHandler(t3, e3) {
      return this._core.registerEscHandler(t3, e3);
    }
    addEscHandler(t3, e3) {
      return this.registerEscHandler(t3, e3);
    }
    registerOscHandler(t3, e3) {
      return this._core.registerOscHandler(t3, e3);
    }
    addOscHandler(t3, e3) {
      return this.registerOscHandler(t3, e3);
    }
  };
  var Ln2 = class {
    constructor(t3) {
      this._core = t3;
    }
    register(t3) {
      this._core.unicodeService.register(t3);
    }
    get versions() {
      return this._core.unicodeService.versions;
    }
    get activeVersion() {
      return this._core.unicodeService.activeVersion;
    }
    set activeVersion(t3) {
      this._core.unicodeService.activeVersion = t3;
    }
  };
  var Ic = ["cols", "rows"];
  var Ue2 = 0;
  var Dl = class extends D4 {
    constructor(t3) {
      super(), this._core = this._register(new yn2(t3)), this._addonManager = this._register(new xn2()), this._publicOptions = { ...this._core.options };
      let e3 = (r3) => this._core.options[r3], i3 = (r3, n2) => {
        this._checkReadonlyOptions(r3), this._core.options[r3] = n2;
      };
      for (let r3 in this._core.options) {
        let n2 = { get: e3.bind(this, r3), set: i3.bind(this, r3) };
        Object.defineProperty(this._publicOptions, r3, n2);
      }
    }
    _checkReadonlyOptions(t3) {
      if (Ic.includes(t3)) throw new Error(`Option "${t3}" can only be set in the constructor`);
    }
    _checkProposedApi() {
      if (!this._core.optionsService.rawOptions.allowProposedApi) throw new Error("You must set the allowProposedApi option to true to use proposed API");
    }
    get onBell() {
      return this._core.onBell;
    }
    get onBinary() {
      return this._core.onBinary;
    }
    get onCursorMove() {
      return this._core.onCursorMove;
    }
    get onData() {
      return this._core.onData;
    }
    get onKey() {
      return this._core.onKey;
    }
    get onLineFeed() {
      return this._core.onLineFeed;
    }
    get onRender() {
      return this._core.onRender;
    }
    get onResize() {
      return this._core.onResize;
    }
    get onScroll() {
      return this._core.onScroll;
    }
    get onSelectionChange() {
      return this._core.onSelectionChange;
    }
    get onTitleChange() {
      return this._core.onTitleChange;
    }
    get onWriteParsed() {
      return this._core.onWriteParsed;
    }
    get element() {
      return this._core.element;
    }
    get parser() {
      return this._parser || (this._parser = new Rn2(this._core)), this._parser;
    }
    get unicode() {
      return this._checkProposedApi(), new Ln2(this._core);
    }
    get textarea() {
      return this._core.textarea;
    }
    get rows() {
      return this._core.rows;
    }
    get cols() {
      return this._core.cols;
    }
    get buffer() {
      return this._buffer || (this._buffer = this._register(new Dn2(this._core))), this._buffer;
    }
    get markers() {
      return this._checkProposedApi(), this._core.markers;
    }
    get modes() {
      let t3 = this._core.coreService.decPrivateModes, e3 = "none";
      switch (this._core.coreMouseService.activeProtocol) {
        case "X10":
          e3 = "x10";
          break;
        case "VT200":
          e3 = "vt200";
          break;
        case "DRAG":
          e3 = "drag";
          break;
        case "ANY":
          e3 = "any";
          break;
      }
      return { applicationCursorKeysMode: t3.applicationCursorKeys, applicationKeypadMode: t3.applicationKeypad, bracketedPasteMode: t3.bracketedPasteMode, insertMode: this._core.coreService.modes.insertMode, mouseTrackingMode: e3, originMode: t3.origin, reverseWraparoundMode: t3.reverseWraparound, sendFocusMode: t3.sendFocus, synchronizedOutputMode: t3.synchronizedOutput, wraparoundMode: t3.wraparound };
    }
    get options() {
      return this._publicOptions;
    }
    set options(t3) {
      for (let e3 in t3) this._publicOptions[e3] = t3[e3];
    }
    blur() {
      this._core.blur();
    }
    focus() {
      this._core.focus();
    }
    input(t3, e3 = true) {
      this._core.input(t3, e3);
    }
    resize(t3, e3) {
      this._verifyIntegers(t3, e3), this._core.resize(t3, e3);
    }
    open(t3) {
      this._core.open(t3);
    }
    attachCustomKeyEventHandler(t3) {
      this._core.attachCustomKeyEventHandler(t3);
    }
    attachCustomWheelEventHandler(t3) {
      this._core.attachCustomWheelEventHandler(t3);
    }
    registerLinkProvider(t3) {
      return this._core.registerLinkProvider(t3);
    }
    registerCharacterJoiner(t3) {
      return this._checkProposedApi(), this._core.registerCharacterJoiner(t3);
    }
    deregisterCharacterJoiner(t3) {
      this._checkProposedApi(), this._core.deregisterCharacterJoiner(t3);
    }
    registerMarker(t3 = 0) {
      return this._verifyIntegers(t3), this._core.registerMarker(t3);
    }
    registerDecoration(t3) {
      return this._checkProposedApi(), this._verifyPositiveIntegers(t3.x ?? 0, t3.width ?? 0, t3.height ?? 0), this._core.registerDecoration(t3);
    }
    hasSelection() {
      return this._core.hasSelection();
    }
    select(t3, e3, i3) {
      this._verifyIntegers(t3, e3, i3), this._core.select(t3, e3, i3);
    }
    getSelection() {
      return this._core.getSelection();
    }
    getSelectionPosition() {
      return this._core.getSelectionPosition();
    }
    clearSelection() {
      this._core.clearSelection();
    }
    selectAll() {
      this._core.selectAll();
    }
    selectLines(t3, e3) {
      this._verifyIntegers(t3, e3), this._core.selectLines(t3, e3);
    }
    dispose() {
      super.dispose();
    }
    scrollLines(t3) {
      this._verifyIntegers(t3), this._core.scrollLines(t3);
    }
    scrollPages(t3) {
      this._verifyIntegers(t3), this._core.scrollPages(t3);
    }
    scrollToTop() {
      this._core.scrollToTop();
    }
    scrollToBottom() {
      this._core.scrollToBottom();
    }
    scrollToLine(t3) {
      this._verifyIntegers(t3), this._core.scrollToLine(t3);
    }
    clear() {
      this._core.clear();
    }
    write(t3, e3) {
      this._core.write(t3, e3);
    }
    writeln(t3, e3) {
      this._core.write(t3), this._core.write(`\r
`, e3);
    }
    paste(t3) {
      this._core.paste(t3);
    }
    refresh(t3, e3) {
      this._verifyIntegers(t3, e3), this._core.refresh(t3, e3);
    }
    reset() {
      this._core.reset();
    }
    clearTextureAtlas() {
      this._core.clearTextureAtlas();
    }
    loadAddon(t3) {
      this._addonManager.loadAddon(this, t3);
    }
    static get strings() {
      return { get promptLabel() {
        return mi.get();
      }, set promptLabel(t3) {
        mi.set(t3);
      }, get tooMuchOutput() {
        return _i.get();
      }, set tooMuchOutput(t3) {
        _i.set(t3);
      } };
    }
    _verifyIntegers(...t3) {
      for (Ue2 of t3) if (Ue2 === 1 / 0 || isNaN(Ue2) || Ue2 % 1 !== 0) throw new Error("This API only accepts integers");
    }
    _verifyPositiveIntegers(...t3) {
      for (Ue2 of t3) if (Ue2 && (Ue2 === 1 / 0 || isNaN(Ue2) || Ue2 % 1 !== 0 || Ue2 < 0)) throw new Error("This API only accepts positive integers");
    }
  };

  // node_modules/@xterm/addon-fit/lib/addon-fit.mjs
  /**
   * Copyright (c) 2014-2024 The xterm.js authors. All rights reserved.
   * @license MIT
   *
   * Copyright (c) 2012-2013, Christopher Jeffrey (MIT License)
   * @license MIT
   *
   * Originally forked from (with the author's permission):
   *   Fabrice Bellard's javascript vt100 for jslinux:
   *   http://bellard.org/jslinux/
   *   Copyright (c) 2011 Fabrice Bellard
   */
  var h3 = 2;
  var _4 = 1;
  var o4 = class {
    activate(e3) {
      this._terminal = e3;
    }
    dispose() {
    }
    fit() {
      let e3 = this.proposeDimensions();
      if (!e3 || !this._terminal || isNaN(e3.cols) || isNaN(e3.rows)) return;
      let t3 = this._terminal._core;
      (this._terminal.rows !== e3.rows || this._terminal.cols !== e3.cols) && (t3._renderService.clear(), this._terminal.resize(e3.cols, e3.rows));
    }
    proposeDimensions() {
      if (!this._terminal || !this._terminal.element || !this._terminal.element.parentElement) return;
      let t3 = this._terminal._core._renderService.dimensions;
      if (t3.css.cell.width === 0 || t3.css.cell.height === 0) return;
      let s17 = this._terminal.options.scrollback === 0 ? 0 : this._terminal.options.overviewRuler?.width || 14, r3 = window.getComputedStyle(this._terminal.element.parentElement), l3 = parseInt(r3.getPropertyValue("height")), a7 = Math.max(0, parseInt(r3.getPropertyValue("width"))), i3 = window.getComputedStyle(this._terminal.element), n2 = { top: parseInt(i3.getPropertyValue("padding-top")), bottom: parseInt(i3.getPropertyValue("padding-bottom")), right: parseInt(i3.getPropertyValue("padding-right")), left: parseInt(i3.getPropertyValue("padding-left")) }, m3 = n2.top + n2.bottom, d2 = n2.right + n2.left, c3 = l3 - m3, p3 = a7 - d2 - s17;
      return { cols: Math.max(h3, Math.floor(p3 / t3.css.cell.width)), rows: Math.max(_4, Math.floor(c3 / t3.css.cell.height)) };
    }
  };

  // src/board/shared/terminal-scroll.ts
  function findLastContentRow(rows, lineAt) {
    const count = Math.max(1, Math.floor(rows));
    for (let row = count - 1; row >= 0; row -= 1) {
      const line = lineAt(row);
      if (!line) continue;
      if (line.translateToString(true).trim().length > 0) return row;
    }
    return -1;
  }
  function resolveScrollTargetRow(cursorY, lastContentRow, rows) {
    const count = Math.max(1, Math.floor(rows));
    return Math.max(0, Math.min(count - 1, Math.max(Math.floor(cursorY), Math.floor(lastContentRow))));
  }
  function cursorScrollTop(input) {
    const rows = Math.max(1, Math.floor(input.rows));
    const paddingTop = Math.max(0, input.paddingTop ?? 0);
    const paddingBottom = Math.max(0, input.paddingBottom ?? 0);
    const rowHeight = input.screenHeight > 0 ? input.screenHeight / rows : 0;
    const cursorRow = Math.max(0, Math.min(rows - 1, Math.floor(input.cursorY)));
    const maxScroll = Math.max(0, input.scrollHeight - input.clientHeight);
    if (rowHeight <= 0) return maxScroll;
    const cursorTop = paddingTop + cursorRow * rowHeight;
    const cursorBottom = cursorTop + rowHeight;
    const desiredBottom = cursorBottom + paddingBottom;
    const viewBottom = input.scrollTop + input.clientHeight;
    if (desiredBottom > viewBottom) {
      return Math.min(maxScroll, Math.max(0, desiredBottom - input.clientHeight));
    }
    if (cursorTop < input.scrollTop) {
      return Math.min(maxScroll, Math.max(0, cursorTop - rowHeight));
    }
    return Math.min(maxScroll, Math.max(0, input.scrollTop));
  }
  function resolveFollowAfterScroll(params) {
    const threshold = params.threshold ?? 24;
    if (Math.abs(params.nextTop - params.previousTop) < 1) return null;
    if (params.nextTop < params.previousTop) return false;
    const followTarget = Math.min(params.maxScroll, params.targetTop);
    return params.nextTop >= followTarget - threshold || params.maxScroll - params.nextTop <= threshold;
  }
  var FOLLOW_BOTTOM_THRESHOLD = 24;
  function normalizeWheelDelta(input) {
    const lineUnit = input.lineHeight && input.lineHeight > 0 ? input.lineHeight : 16;
    const pageUnit = input.pageHeight && input.pageHeight > 0 ? input.pageHeight : 600;
    const unit = input.deltaMode === 1 ? lineUnit : input.deltaMode === 2 ? pageUnit : 1;
    return { x: input.deltaX * unit, y: input.deltaY * unit };
  }
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function resolveWheelRoute(input) {
    const normalized = normalizeWheelDelta({
      deltaX: input.deltaX,
      deltaY: input.deltaY,
      deltaMode: input.deltaMode,
      pageHeight: input.pageHeight,
      lineHeight: input.lineHeight
    });
    let horizontal = normalized.x;
    let vertical = normalized.y;
    if (input.shiftKey && horizontal === 0 && vertical !== 0) {
      horizontal = vertical;
      vertical = 0;
    }
    const maxTop = Math.max(0, input.wrapScrollHeight - input.wrapClientHeight);
    const maxLeft = Math.max(0, input.wrapScrollWidth - input.wrapClientWidth);
    let wrapScrollTop = clamp(input.wrapScrollTop, 0, maxTop);
    let wrapScrollLeft = clamp(input.wrapScrollLeft, 0, maxLeft);
    let xtermScrollLines = 0;
    let handled = false;
    let stickToBottom = null;
    const rowHeight = input.rowHeight && input.rowHeight > 0 ? input.rowHeight : input.lineHeight && input.lineHeight > 0 ? input.lineHeight : 16;
    if (horizontal !== 0 && maxLeft > 0) {
      wrapScrollLeft = clamp(wrapScrollLeft + horizontal, 0, maxLeft);
      handled = true;
    }
    if (vertical < 0) {
      handled = true;
      const amount = -vertical;
      const wrapperClimb = Math.min(amount, wrapScrollTop);
      wrapScrollTop -= wrapperClimb;
      const remaining = amount - wrapperClimb;
      if (remaining > 0 && input.xtermViewportY > 0) {
        const requestedLines = Math.max(1, Math.round(remaining / rowHeight));
        xtermScrollLines = -Math.min(input.xtermViewportY, requestedLines);
      }
      stickToBottom = false;
    } else if (vertical > 0) {
      handled = true;
      const amount = vertical;
      let remaining = amount;
      if (input.xtermViewportY < input.xtermBaseY) {
        const availableLines = input.xtermBaseY - input.xtermViewportY;
        const requestedLines = Math.max(1, Math.round(amount / rowHeight));
        const downLines = Math.min(availableLines, requestedLines);
        xtermScrollLines = downLines;
        remaining = Math.max(0, amount - Math.min(amount, downLines * rowHeight));
      }
      if (remaining > 0) {
        wrapScrollTop = clamp(wrapScrollTop + remaining, 0, maxTop);
      }
      const nextViewportY = Math.max(0, input.xtermViewportY + xtermScrollLines);
      stickToBottom = nextViewportY >= input.xtermBaseY && maxTop - wrapScrollTop <= FOLLOW_BOTTOM_THRESHOLD;
    }
    return { handled, wrapScrollTop, wrapScrollLeft, xtermScrollLines, stickToBottom };
  }

  // src/board-ui/features/terminal-interactive/xterm-helpers.ts
  function positiveInt(value) {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
  }
  function decodeBase64Chunk(data) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }
  function parseEventPayload(event) {
    try {
      return JSON.parse(event.data);
    } catch {
      return null;
    }
  }
  function normalizeSnapshotText(source) {
    return String(source ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n/g, "\r\n");
  }
  function screenHeightFor(term) {
    const screen = term.element?.querySelector(".xterm-screen");
    return Number.parseFloat(screen?.style.height ?? "") || screen?.offsetHeight || 0;
  }
  function wrapVerticalPadding(wrap) {
    if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
      return { paddingTop: 0, paddingBottom: 0 };
    }
    const style = window.getComputedStyle(wrap);
    const paddingTop = Number.parseFloat(style.paddingTop ?? "") || 0;
    const paddingBottom = Number.parseFloat(style.paddingBottom ?? "") || 0;
    return { paddingTop, paddingBottom };
  }
  function targetRowFor(term) {
    const buffer = term.buffer.active;
    const lastContentRow = findLastContentRow(
      term.rows,
      (row) => buffer.getLine(buffer.baseY + row) ?? buffer.getLine(buffer.viewportY + row)
    );
    return resolveScrollTargetRow(buffer.cursorY, lastContentRow, term.rows);
  }
  function scrollTerminalToCursor(term, wrap, onScrollTop, interactive = false) {
    if (!wrap || interactive) return;
    const padding = wrapVerticalPadding(wrap);
    const targetRow = targetRowFor(term);
    const nextTop = cursorScrollTop({
      screenHeight: screenHeightFor(term),
      rows: term.rows,
      cursorY: targetRow,
      scrollTop: wrap.scrollTop,
      clientHeight: wrap.clientHeight,
      scrollHeight: wrap.scrollHeight,
      paddingTop: padding.paddingTop,
      paddingBottom: padding.paddingBottom
    });
    if (Math.abs(nextTop - wrap.scrollTop) >= 0.5) {
      wrap.scrollTop = nextTop;
      onScrollTop?.(nextTop);
    }
  }

  // src/board-ui/features/terminal-interactive/useTerminalEngine.ts
  function useTerminalEngine({
    refs,
    terminal,
    setHasSelection,
    setDims,
    onToast
  }) {
    const {
      hostRef,
      wrapRef,
      termRef,
      fitNowRef,
      applyFixedSizeRef,
      clearFixedSizeRef,
      fixedSizeRef,
      stickToBottomRef,
      observedScrollTopRef,
      interactiveActiveRef,
      streamIdRef,
      inputGenerationRef,
      pendingInputRef,
      inputFlushScheduledRef,
      inputQueueRef,
      requestResizeRef,
      setInteractiveLayoutRef,
      mouseFilterRef
    } = refs;
    const onToastRef = _2(onToast);
    onToastRef.current = onToast;
    const copySelectionRef = _2(async () => {
    });
    const queueTerminalInput = (data) => {
      if (!data || !interactiveActiveRef.current || !streamIdRef.current) return;
      pendingInputRef.current += data;
      if (inputFlushScheduledRef.current) return;
      inputFlushScheduledRef.current = true;
      void Promise.resolve().then(() => {
        inputFlushScheduledRef.current = false;
        const text2 = pendingInputRef.current;
        pendingInputRef.current = "";
        if (!text2) return;
        const streamId = streamIdRef.current;
        const generation = inputGenerationRef.current;
        if (!streamId || !interactiveActiveRef.current) return;
        for (const chunk of splitUtf8Text(text2)) {
          const payload = encodeUtf8Base64(chunk);
          inputQueueRef.current = inputQueueRef.current.then(async () => {
            if (generation !== inputGenerationRef.current || streamIdRef.current !== streamId) return;
            try {
              await fetch("/api/terminals/input", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ streamId, data: payload })
              });
            } catch {
            }
          }).catch(() => void 0);
        }
      });
    };
    const copySelection = async () => {
      const term = termRef.current;
      const selection = term?.getSelection() ?? "";
      if (!selection) return;
      const copied = await copyTextToClipboard(selection);
      onToastRef.current(copied ? "\u5DF2\u590D\u5236\u9009\u4E2D\u5185\u5BB9" : "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236");
    };
    copySelectionRef.current = copySelection;
    y2(() => {
      const host = hostRef.current;
      if (!host) return;
      let disposed = false;
      let sizeRaf = 0;
      const term = new Dl({
        disableStdin: true,
        convertEol: false,
        cursorBlink: false,
        cursorStyle: "bar",
        fontFamily: '"JetBrains Mono", "JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "CaskaydiaCove Nerd Font", "MesloLGS NF", "FiraCode Nerd Font", "SFMono-Regular", Menlo, Monaco, Consolas, "DejaVu Sans Mono", "Liberation Mono", "Symbols Nerd Font Mono", "Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei", monospace',
        fontSize: 13,
        lineHeight: 1.4,
        rescaleOverlappingGlyphs: true,
        scrollback: 2e3,
        theme: {
          background: "#0c1017",
          foreground: "#d7e0eb",
          cursor: "#0c1017",
          selectionBackground: "#334155",
          black: "#0c1017",
          red: "#f87171",
          green: "#34d399",
          yellow: "#fbbf24",
          blue: "#7dd3fc",
          magenta: "#c4b5fd",
          cyan: "#67e8f9",
          white: "#d7e0eb",
          brightBlack: "#64748b",
          brightRed: "#fca5a5",
          brightGreen: "#6ee7b7",
          brightYellow: "#fcd34d",
          brightBlue: "#93c5fd",
          brightMagenta: "#ddd6fe",
          brightCyan: "#a5f3fc",
          brightWhite: "#f8fafc"
        }
      });
      const fit = new o4();
      term.loadAddon(fit);
      term.open(host);
      termRef.current = term;
      term.attachCustomKeyEventHandler((event) => {
        if (event.type !== "keydown") return true;
        const key = event.key.toLowerCase();
        const commandKey = event.ctrlKey || event.metaKey;
        if (commandKey && !event.altKey && key === "v") return true;
        const hasSelection = term.hasSelection();
        if (hasSelection && commandKey && !event.altKey && key === "c") {
          event.preventDefault();
          event.stopPropagation();
          void copySelectionRef.current();
          return false;
        }
        if (event.metaKey && !event.altKey && key === "c") return true;
        if (event.ctrlKey && !event.shiftKey && !event.altKey && key === "c") {
          return interactiveActiveRef.current;
        }
        return true;
      });
      const selectionDisposable = term.onSelectionChange(() => {
        if (!disposed) setHasSelection(term.hasSelection());
      });
      const dataDisposable = term.onData((data) => {
        if (disposed) return;
        queueTerminalInput(data);
      });
      const handleWheel = (event) => {
        if (disposed) return;
        const wrap2 = wrapRef.current;
        if (!wrap2) return;
        const buffer = term.buffer.active;
        const screenHeight = screenHeightFor(term);
        const rowHeight = term.rows > 0 && screenHeight > 0 ? screenHeight / term.rows : 0;
        const route = resolveWheelRoute({
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          shiftKey: event.shiftKey,
          pageHeight: wrap2.clientHeight,
          lineHeight: rowHeight > 0 ? rowHeight : void 0,
          rowHeight,
          wrapScrollTop: wrap2.scrollTop,
          wrapScrollLeft: wrap2.scrollLeft,
          wrapScrollHeight: wrap2.scrollHeight,
          wrapClientHeight: wrap2.clientHeight,
          wrapScrollWidth: wrap2.scrollWidth,
          wrapClientWidth: wrap2.clientWidth,
          xtermViewportY: buffer.viewportY,
          xtermBaseY: buffer.baseY
        });
        if (!route.handled) return;
        event.preventDefault();
        event.stopPropagation();
        if (route.xtermScrollLines !== 0) term.scrollLines(route.xtermScrollLines);
        if (Math.abs(route.wrapScrollLeft - wrap2.scrollLeft) >= 0.5) wrap2.scrollLeft = route.wrapScrollLeft;
        if (Math.abs(route.wrapScrollTop - wrap2.scrollTop) >= 0.5) {
          observedScrollTopRef.current = route.wrapScrollTop;
          wrap2.scrollTop = route.wrapScrollTop;
        }
        if (route.stickToBottom !== null) stickToBottomRef.current = route.stickToBottom;
      };
      const wrap = wrapRef.current;
      wrap?.addEventListener("wheel", handleWheel, { capture: true, passive: false });
      fixedSizeRef.current = null;
      host.style.width = "";
      host.style.height = "";
      const proposedDimensions = () => {
        try {
          const proposed = fit.proposeDimensions();
          if (proposed && Number.isFinite(proposed.cols) && Number.isFinite(proposed.rows) && proposed.cols > 0 && proposed.rows > 0) {
            return { cols: proposed.cols, rows: proposed.rows };
          }
        } catch {
        }
        return null;
      };
      const fitToContainer = () => {
        if (disposed) return;
        const proposed = proposedDimensions();
        if (!proposed) return;
        try {
          fit.fit();
        } catch {
        }
      };
      const fitInteractive = () => {
        if (disposed || !interactiveActiveRef.current) return;
        fixedSizeRef.current = null;
        host.style.width = "";
        host.style.height = "";
        try {
          fit.fit();
        } catch {
        }
        const wrapNow = wrapRef.current;
        if (wrapNow) {
          wrapNow.scrollTop = 0;
          wrapNow.scrollLeft = 0;
          observedScrollTopRef.current = 0;
        }
        stickToBottomRef.current = true;
        const actualCols = Math.max(2, term.cols || 80);
        const actualRows = Math.max(1, term.rows || 24);
        setDims({ cols: actualCols, rows: actualRows });
        requestResizeRef.current?.(actualCols, actualRows);
      };
      const fitNow = () => {
        if (disposed) return;
        if (interactiveActiveRef.current) {
          fitInteractive();
          return;
        }
        if (fixedSizeRef.current) return;
        fitToContainer();
      };
      fitNowRef.current = fitNow;
      const applyInteractiveLayout = (active) => {
        if (disposed) return;
        interactiveActiveRef.current = active;
        if (active) {
          term.options.disableStdin = false;
          fitInteractive();
          term.focus();
        } else {
          term.options.disableStdin = true;
        }
      };
      setInteractiveLayoutRef.current = applyInteractiveLayout;
      const syncHostToScreen = () => {
        if (disposed) return;
        if (interactiveActiveRef.current) {
          host.style.width = "";
          host.style.height = "";
          return;
        }
        const screen = host.querySelector(".xterm-screen");
        if (!screen) return;
        const width = Number.parseFloat(screen.style.width) || screen.offsetWidth;
        const height = Number.parseFloat(screen.style.height) || screen.offsetHeight;
        if (width > 0) host.style.width = `${Math.ceil(width)}px`;
        if (height > 0) host.style.height = `${Math.ceil(height)}px`;
        const wrapNow = wrapRef.current;
        if (wrapNow) observedScrollTopRef.current = wrapNow.scrollTop;
      };
      const scheduleScrollToCursor = () => {
        cancelAnimationFrame(sizeRaf);
        sizeRaf = requestAnimationFrame(() => {
          if (disposed) return;
          syncHostToScreen();
          if (!stickToBottomRef.current) return;
          scrollTerminalToCursor(term, wrapRef.current, (top) => {
            observedScrollTopRef.current = top;
          }, interactiveActiveRef.current);
        });
      };
      const applyFixedSize = (cols, rows, mode = "live") => {
        if (disposed) return;
        if (mode === "live" && interactiveActiveRef.current) {
          fitInteractive();
          return;
        }
        let targetCols = Math.max(2, Math.floor(cols));
        const targetRows = Math.max(1, Math.floor(rows));
        if (mode === "snapshot") {
          const proposed = proposedDimensions();
          if (proposed) targetCols = Math.max(targetCols, proposed.cols);
        }
        fixedSizeRef.current = { cols: targetCols, rows: targetRows };
        try {
          term.resize(targetCols, targetRows);
        } catch {
        }
        syncHostToScreen();
        scheduleScrollToCursor();
      };
      applyFixedSizeRef.current = applyFixedSize;
      const clearFixedSize = () => {
        if (disposed) return;
        fixedSizeRef.current = null;
        host.style.width = "";
        host.style.height = "";
        fitToContainer();
      };
      clearFixedSizeRef.current = clearFixedSize;
      fitNow();
      const initialRaf = requestAnimationFrame(fitNow);
      window.addEventListener("resize", fitNow);
      let observer = null;
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(fitNow);
        observer.observe(host);
      }
      const fontsReady = typeof document !== "undefined" ? document.fonts?.ready : void 0;
      if (fontsReady) {
        void fontsReady.then(() => {
          if (disposed) return;
          const fixed = fixedSizeRef.current;
          if (fixed) {
            try {
              term.resize(fixed.cols, fixed.rows);
            } catch {
            }
            scheduleScrollToCursor();
          } else {
            fitNow();
          }
        }).catch(() => {
        });
      }
      return () => {
        disposed = true;
        cancelAnimationFrame(initialRaf);
        cancelAnimationFrame(sizeRaf);
        wrap?.removeEventListener("wheel", handleWheel, { capture: true });
        window.removeEventListener("resize", fitNow);
        observer?.disconnect();
        selectionDisposable.dispose();
        dataDisposable.dispose();
        fitNowRef.current = null;
        applyFixedSizeRef.current = null;
        clearFixedSizeRef.current = null;
        setInteractiveLayoutRef.current = null;
        interactiveActiveRef.current = false;
        fixedSizeRef.current = null;
        host.style.width = "";
        host.style.height = "";
        term.dispose();
        termRef.current = null;
      };
    }, [terminal.address]);
    const handleWrapScroll = () => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const top = wrap.scrollTop;
      const previous = observedScrollTopRef.current;
      const term = termRef.current;
      let targetTop = top;
      if (term) {
        const padding = wrapVerticalPadding(wrap);
        targetTop = cursorScrollTop({
          screenHeight: screenHeightFor(term),
          rows: term.rows,
          cursorY: targetRowFor(term),
          scrollTop: top,
          clientHeight: wrap.clientHeight,
          scrollHeight: wrap.scrollHeight,
          paddingTop: padding.paddingTop,
          paddingBottom: padding.paddingBottom
        });
      }
      const following = resolveFollowAfterScroll({
        previousTop: previous,
        nextTop: top,
        targetTop,
        maxScroll: Math.max(0, wrap.scrollHeight - wrap.clientHeight)
      });
      if (following === null) return;
      observedScrollTopRef.current = top;
      if (!following) {
        stickToBottomRef.current = false;
        return;
      }
      const buffer = term?.buffer.active;
      stickToBottomRef.current = !buffer || buffer.viewportY >= buffer.baseY;
    };
    return { copySelection, handleWrapScroll };
  }

  // src/board-ui/features/terminal-interactive/useTerminalStream.ts
  function useTerminalStream({
    refs,
    terminal,
    modePref,
    reloadNonce,
    setPhase,
    setDims,
    setLineCount,
    setInteractiveActive,
    setFallbackReason
  }) {
    const {
      wrapRef,
      termRef,
      fitNowRef,
      applyFixedSizeRef,
      clearFixedSizeRef,
      stickToBottomRef,
      observedScrollTopRef,
      interactiveActiveRef,
      streamIdRef,
      inputGenerationRef,
      pendingInputRef,
      resizeTimerRef,
      lastSentSizeRef,
      requestResizeRef,
      setInteractiveLayoutRef,
      mouseFilterRef
    } = refs;
    y2(() => {
      const term = termRef.current;
      if (!term) return;
      const address = terminal.address;
      let disposed = false;
      let source = null;
      let snapshotRequested = false;
      const controller = new AbortController();
      stickToBottomRef.current = true;
      mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
      const clearResizeTimer = () => {
        if (resizeTimerRef.current) {
          clearTimeout(resizeTimerRef.current);
          resizeTimerRef.current = 0;
        }
      };
      const resetInteractiveState = () => {
        interactiveActiveRef.current = false;
        streamIdRef.current = null;
        inputGenerationRef.current += 1;
        pendingInputRef.current = "";
        lastSentSizeRef.current = null;
        clearResizeTimer();
        setInteractiveActive(false);
        setInteractiveLayoutRef.current?.(false);
      };
      const scheduleResize = (cols, rows) => {
        if (disposed) return;
        if (!interactiveActiveRef.current || !streamIdRef.current) return;
        clearResizeTimer();
        resizeTimerRef.current = window.setTimeout(() => {
          resizeTimerRef.current = 0;
          const streamId = streamIdRef.current;
          if (!streamId || !interactiveActiveRef.current) return;
          if (lastSentSizeRef.current && lastSentSizeRef.current.cols === cols && lastSentSizeRef.current.rows === rows) return;
          lastSentSizeRef.current = { cols, rows };
          void fetch("/api/terminals/resize", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ streamId, cols, rows })
          }).catch(() => {
          });
        }, 120);
      };
      requestResizeRef.current = scheduleResize;
      const closeSource = () => {
        if (!source) return;
        try {
          source.close();
        } catch {
        }
        source = null;
      };
      const scrollToCursor = () => {
        if (disposed) return;
        term.scrollToBottom();
        scrollTerminalToCursor(term, wrapRef.current, (top) => {
          observedScrollTopRef.current = top;
        }, interactiveActiveRef.current);
      };
      const loadSnapshot = async () => {
        setPhase("snapshot");
        setFallbackReason(null);
        resetInteractiveState();
        try {
          const response = await fetch(`/api/terminals/read?id=${encodeURIComponent(address)}&lines=200`, {
            credentials: "same-origin",
            signal: controller.signal
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          if (disposed) return;
          const output = typeof payload.output === "string" && payload.output ? payload.output : "\uFF08\u65E0\u8F93\u51FA\uFF09";
          const cols = positiveInt(payload.cols);
          const rows = positiveInt(payload.rows);
          term.reset();
          mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
          clearFixedSizeRef.current?.();
          if (cols !== null && rows !== null) {
            setDims({ cols, rows });
            applyFixedSizeRef.current?.(cols, rows, "snapshot");
          } else {
            setDims(null);
          }
          setLineCount(output.split(/\r?\n/).length);
          const filteredSnapshot = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, normalizeSnapshotText(output));
          mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
          term.write(filteredSnapshot.text, () => {
            if (disposed || termRef.current !== term) return;
            stickToBottomRef.current = true;
            scrollToCursor();
          });
        } catch (error) {
          if (disposed || error?.name === "AbortError") return;
          setLineCount(0);
          term.reset();
          mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
          term.write(`\u8BFB\u53D6\u5931\u8D25: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
      const requestSnapshot = () => {
        if (disposed || snapshotRequested) return;
        snapshotRequested = true;
        closeSource();
        void loadSnapshot();
      };
      clearFixedSizeRef.current?.();
      const wrap = wrapRef.current;
      if (wrap) {
        wrap.scrollTop = 0;
        wrap.scrollLeft = 0;
        observedScrollTopRef.current = 0;
      }
      setDims(null);
      setLineCount(0);
      setFallbackReason(null);
      setInteractiveActive(false);
      interactiveActiveRef.current = false;
      if (terminal.state !== "live") {
        requestSnapshot();
      } else {
        setPhase("connecting");
        term.reset();
        mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
        fitNowRef.current?.();
        if (typeof EventSource === "undefined") {
          requestSnapshot();
        } else {
          const initialCols = Math.max(2, term.cols || 80);
          const initialRows = Math.max(1, term.rows || 24);
          const modeQuery = modePref === "interactive" ? "interactive" : "observe";
          const sizeQuery = modeQuery === "interactive" ? `&cols=${initialCols}&rows=${initialRows}` : "";
          source = new EventSource(`/api/terminals/stream?id=${encodeURIComponent(address)}&history=200&mode=${modeQuery}${sizeQuery}`);
          let gotMeta = false;
          source.onopen = () => {
            if (!disposed && !gotMeta) setPhase("connecting");
          };
          source.onerror = () => {
            if (disposed || snapshotRequested || !source) return;
            setPhase("reconnecting");
          };
          source.addEventListener("meta", (event) => {
            if (disposed) return;
            const meta = parseEventPayload(event);
            if (!meta) return;
            if (meta.mode === "snapshot") {
              requestSnapshot();
              return;
            }
            if (meta.mode === "interactive" && typeof meta.streamId === "string" && meta.streamId) {
              const reconnected2 = gotMeta;
              gotMeta = true;
              if (reconnected2) {
                term.reset();
                mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
                stickToBottomRef.current = true;
                const currentWrap = wrapRef.current;
                if (currentWrap) {
                  currentWrap.scrollTop = 0;
                  currentWrap.scrollLeft = 0;
                  observedScrollTopRef.current = 0;
                }
              }
              streamIdRef.current = meta.streamId;
              inputGenerationRef.current += 1;
              pendingInputRef.current = "";
              lastSentSizeRef.current = null;
              setFallbackReason(null);
              setPhase("live");
              setInteractiveActive(true);
              setInteractiveLayoutRef.current?.(true);
              if (!term.cols || !term.rows) {
                setDims({
                  cols: positiveInt(meta.cols) ?? 80,
                  rows: positiveInt(meta.rows) ?? 24
                });
              }
              return;
            }
            if (meta.mode !== "live") return;
            const reconnected = gotMeta;
            gotMeta = true;
            if (reconnected) {
              term.reset();
              mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
              stickToBottomRef.current = true;
              const currentWrap = wrapRef.current;
              if (currentWrap) {
                currentWrap.scrollTop = 0;
                currentWrap.scrollLeft = 0;
                observedScrollTopRef.current = 0;
              }
            }
            streamIdRef.current = null;
            inputGenerationRef.current += 1;
            pendingInputRef.current = "";
            lastSentSizeRef.current = null;
            clearResizeTimer();
            setFallbackReason(typeof meta.fallbackReason === "string" && meta.fallbackReason ? meta.fallbackReason : null);
            setInteractiveActive(false);
            setInteractiveLayoutRef.current?.(false);
            const cols = positiveInt(meta.cols) ?? 80;
            const rows = positiveInt(meta.rows) ?? 24;
            setDims({ cols, rows });
            setPhase("live");
            applyFixedSizeRef.current?.(cols, rows, "live");
          });
          source.addEventListener("chunk", (event) => {
            if (disposed) return;
            const payload = parseEventPayload(event);
            if (!payload || typeof payload.data !== "string") return;
            let rawBytes;
            try {
              rawBytes = decodeBase64Chunk(payload.data);
            } catch {
              return;
            }
            const filtered = filterMouseTrackingBytes(mouseFilterRef.current, rawBytes);
            mouseFilterRef.current = filtered.state;
            const bytes = filtered.bytes;
            if (bytes.length === 0) return;
            term.write(bytes, () => {
              if (disposed || termRef.current !== term) return;
              if (stickToBottomRef.current) scrollToCursor();
            });
          });
          source.addEventListener("size", (event) => {
            if (disposed) return;
            if (interactiveActiveRef.current) return;
            const payload = parseEventPayload(event);
            if (!payload) return;
            const cols = positiveInt(payload.cols);
            const rows = positiveInt(payload.rows);
            if (cols === null || rows === null) return;
            setDims({ cols, rows });
            applyFixedSizeRef.current?.(cols, rows, "live");
          });
          source.addEventListener("end", () => {
            if (disposed) return;
            requestSnapshot();
          });
        }
      }
      return () => {
        disposed = true;
        closeSource();
        controller.abort();
        requestResizeRef.current = null;
        clearResizeTimer();
        streamIdRef.current = null;
        inputGenerationRef.current += 1;
        pendingInputRef.current = "";
        setInteractiveLayoutRef.current?.(false);
      };
    }, [terminal.address, terminal.state, reloadNonce, modePref]);
  }

  // src/board-ui/features/terminal-interactive/useTerminalSession.ts
  function useTerminalSession({
    terminal,
    modePref,
    reloadNonce,
    visible,
    onToast
  }) {
    const hostRef = _2(null);
    const wrapRef = _2(null);
    const termRef = _2(null);
    const fitNowRef = _2(null);
    const applyFixedSizeRef = _2(null);
    const clearFixedSizeRef = _2(null);
    const fixedSizeRef = _2(null);
    const stickToBottomRef = _2(true);
    const observedScrollTopRef = _2(0);
    const interactiveActiveRef = _2(false);
    const streamIdRef = _2(null);
    const inputGenerationRef = _2(0);
    const pendingInputRef = _2("");
    const inputFlushScheduledRef = _2(false);
    const inputQueueRef = _2(Promise.resolve());
    const resizeTimerRef = _2(0);
    const lastSentSizeRef = _2(null);
    const requestResizeRef = _2(null);
    const setInteractiveLayoutRef = _2(null);
    const mouseFilterRef = _2(EMPTY_MOUSE_TRACKING_STATE);
    const [phase, setPhase] = s2(terminal.state === "live" ? "connecting" : "snapshot");
    const [dims, setDims] = s2(null);
    const [lineCount, setLineCount] = s2(0);
    const [interactiveActive, setInteractiveActive] = s2(false);
    const [fallbackReason, setFallbackReason] = s2(null);
    const [hasSelection, setHasSelection] = s2(false);
    const refs = {
      hostRef,
      wrapRef,
      termRef,
      fitNowRef,
      applyFixedSizeRef,
      clearFixedSizeRef,
      fixedSizeRef,
      stickToBottomRef,
      observedScrollTopRef,
      interactiveActiveRef,
      streamIdRef,
      inputGenerationRef,
      pendingInputRef,
      inputFlushScheduledRef,
      inputQueueRef,
      resizeTimerRef,
      lastSentSizeRef,
      requestResizeRef,
      setInteractiveLayoutRef,
      mouseFilterRef
    };
    const { copySelection, handleWrapScroll } = useTerminalEngine({ refs, terminal, setHasSelection, setDims, onToast });
    useTerminalStream({
      refs,
      terminal,
      modePref,
      reloadNonce,
      setPhase,
      setDims,
      setLineCount,
      setInteractiveActive,
      setFallbackReason
    });
    y2(() => {
      if (!visible) return;
      const raf = requestAnimationFrame(() => fitNowRef.current?.());
      return () => cancelAnimationFrame(raf);
    }, [visible]);
    const modeView = resolveTerminalModeView({
      phase,
      terminalLive: terminal.state === "live",
      modePref,
      interactiveActive,
      fallbackReason
    });
    const statusLabel = phase === "live" ? interactiveActive ? dims ? `INTERACTIVE \xB7 ${dims.cols}\xD7${dims.rows}` : "INTERACTIVE" : dims ? `LIVE \xB7 ${dims.cols}\xD7${dims.rows}` : "LIVE" : phase === "reconnecting" ? "RECONNECTING" : phase === "connecting" ? "CONNECTING" : "SNAPSHOT";
    return {
      refs,
      phase,
      dims,
      lineCount,
      interactiveActive,
      fallbackReason,
      hasSelection,
      copySelection,
      handleWrapScroll,
      modeView,
      statusLabel
    };
  }

  // src/board-ui/features/terminal-interactive/TerminalViewport.tsx
  function TerminalViewport({
    terminal,
    session,
    hidden
  }) {
    const { refs, phase, interactiveActive, lineCount, statusLabel, handleWrapScroll } = session;
    const stateTone = interactiveActive ? "font-semibold text-term-bright" : phase === "live" ? "text-term-title" : phase === "connecting" || phase === "reconnecting" ? "text-term-state" : "text-term-dim";
    return /* @__PURE__ */ a3("div", { class: hidden ? "hidden" : "flex min-h-0 flex-1 flex-col bg-term-bg", "aria-hidden": hidden, children: [
      /* @__PURE__ */ a3("div", { class: "flex items-center justify-between gap-2.5 border-b border-term-line bg-term-bar px-4 py-2 text-[11.5px] text-term-muted", children: [
        /* @__PURE__ */ a3("span", { class: "inline-flex items-center gap-[7px] font-mono tabular-nums text-term-title", children: [
          /* @__PURE__ */ a3(Icon, { name: "terminal", size: 12 }),
          phase === "snapshot" ? `hc read ${terminal.address} \xB7 ${lineCount} lines` : interactiveActive ? `hc attach ${terminal.address}` : `hc attach --observe ${terminal.address}`
        ] }),
        /* @__PURE__ */ a3("div", { class: "inline-flex items-center gap-2.5 font-mono text-[11px] tabular-nums", children: /* @__PURE__ */ a3("span", { class: stateTone, "data-state": interactiveActive ? "interactive" : phase, children: statusLabel }) })
      ] }),
      /* @__PURE__ */ a3(
        "div",
        {
          class: "terminal-surface-wrap flex min-h-0 flex-1 px-3 pt-3 pb-4 pl-[14px]",
          ref: refs.wrapRef,
          onScroll: handleWrapScroll,
          onKeyDown: (event) => {
            if (event.key === "Escape" && refs.interactiveActiveRef.current) {
              const target = event.target;
              if (target && refs.hostRef.current?.contains(target)) {
                event.stopPropagation();
              }
            }
          },
          children: /* @__PURE__ */ a3(
            "div",
            {
              class: "terminal-surface",
              ref: refs.hostRef,
              role: "log",
              "aria-label": "\u7EC8\u7AEF\u8F93\u51FA\u65E5\u5FD7",
              onClick: () => {
                if (refs.interactiveActiveRef.current) refs.termRef.current?.focus();
              }
            }
          )
        }
      )
    ] });
  }

  // src/board-ui/features/terminal-transcript/useTranscript.ts
  function useTranscript({
    terminal,
    active
  }) {
    const [available, setAvailable] = s2(false);
    const [transcript, setTranscript] = s2(null);
    const [loading, setLoading] = s2(false);
    const [error, setError] = s2(null);
    const [refreshNonce, setRefreshNonce] = s2(0);
    const stampRef = _2(0);
    const appliedRequestedAtRef = _2(0);
    const nextStamp = () => {
      const next = Math.max(Date.now(), stampRef.current + 1);
      stampRef.current = next;
      return next;
    };
    y2(() => {
      if (active) return;
      const controller = new AbortController();
      const requestedAt = nextStamp();
      let disposed = false;
      fetchTerminalTranscript(terminal.address, 1, controller.signal).then((payload) => {
        if (disposed || requestedAt < appliedRequestedAtRef.current) return;
        appliedRequestedAtRef.current = requestedAt;
        setAvailable(Boolean(payload.available));
        if (!payload.available) setTranscript(null);
      }).catch(() => {
      });
      return () => {
        disposed = true;
        controller.abort();
      };
    }, [terminal.address, terminal.turn, terminal.status, terminal.state, active]);
    y2(() => {
      if (!active) return;
      const controller = new AbortController();
      const requestedAt = nextStamp();
      let disposed = false;
      const timer = window.setTimeout(() => {
        setLoading(true);
        setError(null);
        fetchTerminalTranscript(terminal.address, 60, controller.signal).then((payload) => {
          if (disposed || requestedAt < appliedRequestedAtRef.current) return;
          appliedRequestedAtRef.current = requestedAt;
          setAvailable(Boolean(payload.available));
          setTranscript(payload.available ? payload : null);
          setLoading(false);
        }).catch((err) => {
          if (disposed || err?.name === "AbortError") return;
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        });
      }, 120);
      return () => {
        disposed = true;
        window.clearTimeout(timer);
        controller.abort();
      };
    }, [terminal.address, terminal.turn, terminal.status, terminal.state, active, refreshNonce]);
    return {
      available,
      transcript,
      loading,
      error,
      refresh: () => setRefreshNonce((value) => value + 1)
    };
  }

  // src/board-ui/features/terminal-transcript/model.ts
  function transcriptMetaParts(transcript) {
    const parts = [];
    if (transcript.model) parts.push(transcript.provider ? `${transcript.provider}/${transcript.model}` : transcript.model);
    if (transcript.thinkingLevel) parts.push(`\u601D\u8003 ${transcript.thinkingLevel}`);
    parts.push(`\u8F6E\u6B21 ${transcript.totals.turns}`);
    parts.push(`Token ${formatTokenCount(transcript.totals.totalTokens)}`);
    parts.push(`\u8D39\u7528 ${formatCostUsd(transcript.totals.costUsd)}`);
    return parts;
  }
  function toolDurationLabel(tool) {
    if (typeof tool.durationMs === "number") return formatDurationMs(tool.durationMs);
    return tool.pending ? "\u8FDB\u884C\u4E2D" : "";
  }
  function toolArgumentsSummary(tool) {
    return tool.argsSummary || tool.toolName;
  }
  function compactionLabel(tokensBefore) {
    return tokensBefore !== null ? `\u4E0A\u4E0B\u6587\u538B\u7F29\u5206\u754C \xB7 \u538B\u7F29\u524D ${formatTokenCount(tokensBefore)} tokens` : "\u4E0A\u4E0B\u6587\u538B\u7F29\u5206\u754C";
  }

  // src/board-ui/features/terminal-transcript/TranscriptEntryView.tsx
  function TranscriptEntryView({ entry }) {
    if (entry.kind === "user") {
      return /* @__PURE__ */ a3("article", { class: "rounded-md border border-hairline bg-subtle px-3 py-2.5", children: [
        /* @__PURE__ */ a3("div", { class: "mb-1.5 inline-flex items-center gap-[5px] text-[11.5px] font-semibold text-muted", children: [
          /* @__PURE__ */ a3(Icon, { name: "send", size: 12 }),
          /* @__PURE__ */ a3("span", { children: "\u7528\u6237\u8F93\u5165" })
        ] }),
        /* @__PURE__ */ a3("pre", { class: "m-0 font-mono text-[12.5px] leading-[1.6] break-words whitespace-pre-wrap text-ink", children: entry.text })
      ] });
    }
    if (entry.kind === "assistant") {
      return /* @__PURE__ */ a3("article", { class: "flex flex-col gap-2", children: [
        entry.thinking ? /* @__PURE__ */ a3("details", { class: "rounded-sm border border-hairline bg-subtle px-2.5 py-1.5", children: [
          /* @__PURE__ */ a3("summary", { class: "cursor-pointer text-[12px] text-muted", children: "\u601D\u8003\u8FC7\u7A0B" }),
          /* @__PURE__ */ a3("pre", { class: "m-0 mt-2 font-mono text-[12px] leading-[1.55] break-words whitespace-pre-wrap text-ink-secondary", children: entry.thinking })
        ] }) : null,
        entry.text ? /* @__PURE__ */ a3("div", { class: "[&_.md-doc]:max-w-[72ch]", children: /* @__PURE__ */ a3(SafeMarkdown, { source: entry.text }) }) : null
      ] });
    }
    if (entry.kind === "compaction") {
      return /* @__PURE__ */ a3("div", { class: "flex items-center gap-2.5 text-[11.5px] text-muted before:flex-1 before:border-t before:border-dashed before:border-line-strong before:content-[''] after:flex-1 after:border-t after:border-dashed after:border-line-strong after:content-['']", role: "separator", children: /* @__PURE__ */ a3("span", { children: compactionLabel(entry.tokensBefore) }) });
    }
    return /* @__PURE__ */ a3(ToolCallRow, { entry });
  }
  function ToolCallRow({ entry }) {
    const [expanded, setExpanded] = s2(false);
    const duration = toolDurationLabel(entry);
    const toolTone = entry.isError ? "border-danger-border bg-danger-soft" : "border-hairline bg-surface";
    return /* @__PURE__ */ a3("article", { class: `overflow-hidden rounded-md border ${toolTone}`, children: [
      /* @__PURE__ */ a3(
        "button",
        {
          type: "button",
          class: "flex w-full cursor-pointer items-center gap-[7px] border-0 bg-transparent px-2.5 py-[7px] text-left text-ink-secondary",
          "aria-expanded": expanded,
          onClick: () => setExpanded((value) => !value),
          children: [
            /* @__PURE__ */ a3("span", { class: "inline-flex h-5 w-5 shrink-0 items-center justify-center text-muted", "aria-hidden": "true", children: /* @__PURE__ */ a3(Icon, { name: "chevronDown", size: 12, class: `transition-transform duration-[140ms] ease-out ${expanded ? "rotate-0" : "-rotate-90"}` }) }),
            /* @__PURE__ */ a3("span", { class: "shrink-0 font-mono text-[12px] font-semibold tabular-nums text-ink", children: entry.toolName }),
            /* @__PURE__ */ a3("span", { class: "min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px] tabular-nums text-muted", children: toolArgumentsSummary(entry) }),
            entry.isError ? /* @__PURE__ */ a3("span", { class: "shrink-0 rounded-[4px] bg-danger px-1.5 py-px text-[10.5px] font-bold tracking-[0.01em] text-white", children: "isError" }) : null,
            duration ? /* @__PURE__ */ a3("span", { class: "shrink-0 font-mono text-[11px] tabular-nums text-muted", children: duration }) : null
          ]
        }
      ),
      expanded ? /* @__PURE__ */ a3("div", { class: "flex flex-col gap-[9px] border-t border-hairline px-[11px] pt-[9px] pb-[11px]", children: [
        /* @__PURE__ */ a3("div", { class: "flex min-w-0 flex-col gap-1", children: [
          /* @__PURE__ */ a3("span", { class: "text-[11px] font-semibold text-muted", children: "\u5165\u53C2" }),
          /* @__PURE__ */ a3("pre", { class: "m-0 max-h-80 overflow-x-auto rounded-sm border border-term-line bg-[#0e131b] px-2.5 py-2 font-mono text-[11.5px] leading-[1.55] break-words whitespace-pre-wrap text-[#dbe4ee]", children: entry.arguments || "{}" })
        ] }),
        /* @__PURE__ */ a3("div", { class: "flex min-w-0 flex-col gap-1", children: [
          /* @__PURE__ */ a3("span", { class: "text-[11px] font-semibold text-muted", children: "\u8F93\u51FA" }),
          /* @__PURE__ */ a3("pre", { class: "m-0 max-h-80 overflow-x-auto rounded-sm border border-term-line bg-[#0e131b] px-2.5 py-2 font-mono text-[11.5px] leading-[1.55] break-words whitespace-pre-wrap text-[#dbe4ee]", children: entry.output || (entry.pending ? "\uFF08\u7B49\u5F85\u8F93\u51FA\uFF09" : "\uFF08\u65E0\u8F93\u51FA\uFF09") })
        ] })
      ] }) : null
    ] });
  }

  // src/board-ui/features/terminal-transcript/TranscriptPanel.tsx
  var META_CHIP = "inline-flex items-center rounded-[5px] border border-hairline bg-surface px-[7px] py-[2px]";
  function TranscriptPanel({
    transcript,
    loading,
    error,
    onRefresh
  }) {
    if (!transcript) {
      return /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col bg-surface", children: /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: loading ? "\u52A0\u8F7D\u4F1A\u8BDD\u6458\u8981\u2026" : error ? error : "\u6682\u65E0\u7ED3\u6784\u5316\u4F1A\u8BDD\u6458\u8981" }) });
    }
    const metaParts = transcriptMetaParts(transcript);
    return /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col bg-surface", children: [
      /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-4 py-[9px]", children: [
        /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center gap-1.5 font-mono text-[11.5px] tabular-nums", children: [
          metaParts.map((part) => /* @__PURE__ */ a3("span", { class: `${META_CHIP} text-ink-secondary`, children: part }, part)),
          transcript.truncated ? /* @__PURE__ */ a3("span", { class: `${META_CHIP} text-muted`, children: "\u5DF2\u622A\u65AD" }) : null
        ] }),
        /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`, onClick: onRefresh, disabled: loading, children: [
          /* @__PURE__ */ a3(Icon, { name: "refresh", size: 13 }),
          /* @__PURE__ */ a3("span", { children: loading ? "\u5237\u65B0\u4E2D\u2026" : "\u5237\u65B0" })
        ] })
      ] }),
      error ? /* @__PURE__ */ a3("div", { class: "mx-4 mt-2.5 rounded-[7px] border border-danger-border bg-danger-soft px-2.5 py-2 text-[12.5px] text-danger", children: error }) : null,
      /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-[18px] pt-4 pb-12 [&>*]:shrink-0", children: transcript.entries.length ? transcript.entries.map((entry, index) => /* @__PURE__ */ a3(TranscriptEntryView, { entry }, `${entry.kind}-${index}`)) : /* @__PURE__ */ a3("div", { class: EMPTY_STATE, children: "\u4F1A\u8BDD\u5C1A\u672A\u4EA7\u751F\u53EF\u5C55\u793A\u6761\u76EE\u3002" }) })
    ] });
  }

  // src/board-ui/features/terminal-actions/useTerminalActions.ts
  function useTerminalActions({
    terminal,
    onToast
  }) {
    const [interrupting, setInterrupting] = s2(false);
    const interrupt = async () => {
      if (interrupting || terminal.state !== "live") return;
      setInterrupting(true);
      try {
        const response = await fetch("/api/terminals/interrupt", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: terminal.address })
        });
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        if (!response.ok) {
          const message = payload && typeof payload.error === "string" ? payload.error : `HTTP ${response.status}`;
          throw new Error(message);
        }
        onToast(`\u5DF2\u53D1\u9001\u4E2D\u65AD: ${terminal.address}`);
      } catch (error) {
        onToast(error instanceof Error ? error.message : String(error));
      } finally {
        setInterrupting(false);
      }
    };
    const copyCommand = async () => {
      const command = `hc attach ${terminal.address}`;
      const copied = await copyTextToClipboard(command);
      if (copied) onToast(`\u5DF2\u590D\u5236\u547D\u4EE4: ${command}`);
      else onToast(command);
    };
    return { interrupting, interrupt, copyCommand };
  }

  // src/board-ui/widgets/terminal-drawer/TerminalDrawer.tsx
  var MODE_BTN_BASE = "inline-flex cursor-pointer items-center justify-center rounded-[4px] border-0 px-2 py-[3px] text-[12.5px] leading-[1.25] font-medium whitespace-nowrap shadow-none transition-[background-color,color] duration-[140ms] ease-out disabled:cursor-not-allowed disabled:opacity-[0.45] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";
  var MODE_BTN_ACTIVE = "bg-surface font-semibold text-ink";
  var MODE_BTN_IDLE = "bg-transparent text-muted";
  var INSPECTOR_BASE = "fixed top-0 right-0 z-[55] flex h-screen flex-col border-l border-hairline bg-surface shadow-float";
  var INSPECTOR_DEFAULT = "w-[min(920px,92vw)] max-[820px]:w-screen";
  var INSPECTOR_EXPANDED = "w-screen max-w-screen";
  function TerminalDrawer({
    terminal,
    linkedAskId,
    onClose,
    onKill,
    onRm,
    onJumpItem,
    onToast
  }) {
    const [expanded, setExpanded] = s2(false);
    const [reloadNonce, setReloadNonce] = s2(0);
    const [modePref, setModePref] = s2("interactive");
    const [pane, setPane] = s2("terminal");
    const session = useTerminalSession({ terminal, modePref, reloadNonce, visible: pane === "terminal", onToast });
    const transcriptState = useTranscript({ terminal, active: pane === "summary" });
    const actions = useTerminalActions({ terminal, onToast });
    const effectiveMode = session.modeView.effectiveMode;
    const interactiveDisabled = session.modeView.interactiveDisabled;
    const labels = Object.entries(terminal.labels ?? {});
    const meta = [terminal.agent, terminal.cwd].filter(Boolean).join(" \xB7 ");
    const modeClass = (active) => `${MODE_BTN_BASE} ${active ? MODE_BTN_ACTIVE : MODE_BTN_IDLE}`;
    const selectInteractive = () => {
      setPane("terminal");
      setModePref("interactive");
    };
    const selectObserve = () => {
      setPane("terminal");
      setModePref("observe");
    };
    return /* @__PURE__ */ a3($, { children: [
      /* @__PURE__ */ a3("div", { class: "fixed inset-0 z-[45] bg-[rgba(15,23,42,0.28)]", "aria-hidden": "true", onClick: onClose }),
      /* @__PURE__ */ a3(
        "div",
        {
          class: `${INSPECTOR_BASE} ${expanded ? INSPECTOR_EXPANDED : INSPECTOR_DEFAULT}`,
          "data-expanded": expanded,
          role: "dialog",
          "aria-modal": "false",
          "aria-label": "\u7EC8\u7AEF\u68C0\u89C6\u5668",
          children: [
            /* @__PURE__ */ a3("header", { class: "flex items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-[14px]", children: [
              /* @__PURE__ */ a3("div", { class: "min-w-0 flex-1", children: [
                /* @__PURE__ */ a3("h2", { class: "m-0 flex flex-wrap items-center gap-2 text-[15px] font-[650]", children: [
                  /* @__PURE__ */ a3(Dot, { tone: terminal.group === "working" ? "working pulse" : terminal.group }),
                  /* @__PURE__ */ a3("span", { class: "tracking-[-0.015em]", children: terminal.name || terminal.address }),
                  /* @__PURE__ */ a3("span", { class: `${CHIP_BASE} font-mono tabular-nums`, children: terminal.address }),
                  /* @__PURE__ */ a3("span", { class: `${BADGE_BASE} ${BADGE_TONES[terminalBadgeClass(terminal.group)] ?? BADGE_TONES.neutral}`, children: GROUP_LABELS[terminal.group] ?? terminal.group })
                ] }),
                /* @__PURE__ */ a3("div", { class: "mt-[5px] flex flex-wrap items-center gap-1.5 font-mono text-[12px] tabular-nums break-all text-muted", children: [
                  /* @__PURE__ */ a3("span", { children: meta }),
                  terminal.turn !== null ? /* @__PURE__ */ a3($, { children: [
                    /* @__PURE__ */ a3("span", { class: "text-line-strong", children: "\xB7" }),
                    /* @__PURE__ */ a3("span", { children: [
                      "turn ",
                      terminal.turn
                    ] })
                  ] }) : null
                ] })
              ] }),
              /* @__PURE__ */ a3("div", { class: "inline-flex shrink-0 items-center gap-1.5", children: [
                /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: `${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`,
                    "aria-pressed": expanded,
                    "aria-label": expanded ? "\u6536\u8D77\u7EC8\u7AEF\u68C0\u89C6\u5668" : "\u5C55\u5F00\u7EC8\u7AEF\u68C0\u89C6\u5668",
                    onClick: () => setExpanded((value) => !value),
                    children: /* @__PURE__ */ a3("span", { children: expanded ? "\u6536\u8D77" : "\u5C55\u5F00" })
                  }
                ),
                /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`, "aria-label": "\u5173\u95ED\u7EC8\u7AEF\u68C0\u89C6\u5668", onClick: onClose, children: /* @__PURE__ */ a3(Icon, { name: "close", size: 15 }) })
              ] })
            ] }),
            /* @__PURE__ */ a3("div", { class: "flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-5 py-2.5", children: [
              /* @__PURE__ */ a3("div", { class: "inline-flex max-w-full items-center gap-[7px] rounded-[7px] border border-control bg-surface py-1 pr-1 pl-2.5", children: [
                /* @__PURE__ */ a3("span", { class: "font-mono text-[12px] select-none text-muted", "aria-hidden": "true", children: "$" }),
                /* @__PURE__ */ a3("code", { class: "font-mono text-[12px] whitespace-nowrap text-ink", children: [
                  "hc attach ",
                  terminal.address
                ] }),
                /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: "inline-flex cursor-pointer items-center gap-1 rounded-[5px] border-0 bg-subtle px-2 py-1 text-[11.5px] font-medium text-ink-secondary transition-[background-color,color] duration-[130ms] ease-out hover:bg-hover hover:text-ink",
                    title: "\u590D\u5236 hc attach \u547D\u4EE4",
                    onClick: () => void actions.copyCommand(),
                    children: [
                      /* @__PURE__ */ a3(Icon, { name: "copy", size: 12 }),
                      /* @__PURE__ */ a3("span", { children: "\u590D\u5236" })
                    ]
                  }
                )
              ] }),
              /* @__PURE__ */ a3("div", { class: "inline-flex flex-wrap items-center gap-1.5", children: [
                /* @__PURE__ */ a3("div", { class: "inline-flex items-center gap-[2px] rounded-sm border border-hairline bg-subtle p-[2px]", role: "group", "aria-label": "\u7EC8\u7AEF\u6A21\u5F0F", children: [
                  transcriptState.available ? /* @__PURE__ */ a3(
                    "button",
                    {
                      type: "button",
                      class: modeClass(pane === "summary"),
                      "aria-pressed": pane === "summary",
                      title: "Pi \u7ED3\u6784\u5316\u4F1A\u8BDD\u6458\u8981",
                      onClick: () => setPane("summary"),
                      children: "\u6458\u8981"
                    }
                  ) : null,
                  /* @__PURE__ */ a3(
                    "button",
                    {
                      type: "button",
                      class: modeClass(pane === "terminal" && effectiveMode === "interactive"),
                      "aria-pressed": pane === "terminal" && effectiveMode === "interactive",
                      disabled: interactiveDisabled,
                      title: interactiveDisabled && session.fallbackReason ? session.fallbackReason : "\u4EA4\u4E92\u8F93\u5165\u4E0E\u81EA\u9002\u5E94\u5C3A\u5BF8",
                      onClick: selectInteractive,
                      children: "\u4EA4\u4E92\u7EC8\u7AEF"
                    }
                  ),
                  /* @__PURE__ */ a3(
                    "button",
                    {
                      type: "button",
                      class: modeClass(pane === "terminal" && effectiveMode === "observe"),
                      "aria-pressed": pane === "terminal" && effectiveMode === "observe",
                      title: "\u53EA\u8BFB\u89C2\u5BDF\u7EC8\u7AEF",
                      onClick: selectObserve,
                      children: "\u53EA\u8BFB\u7EC8\u7AEF"
                    }
                  )
                ] }),
                /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
                    disabled: !session.hasSelection,
                    title: "\u590D\u5236\u9009\u4E2D\u7684\u7EC8\u7AEF\u6587\u672C",
                    onMouseDown: (event) => event.preventDefault(),
                    onClick: () => void session.copySelection(),
                    children: [
                      /* @__PURE__ */ a3(Icon, { name: "copy", size: 13 }),
                      /* @__PURE__ */ a3("span", { children: "\u590D\u5236\u9009\u533A" })
                    ]
                  }
                ),
                /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
                    onClick: () => {
                      if (pane === "summary") transcriptState.refresh();
                      else setReloadNonce((value) => value + 1);
                    },
                    children: [
                      /* @__PURE__ */ a3(Icon, { name: "refresh", size: 13 }),
                      /* @__PURE__ */ a3("span", { children: "\u5237\u65B0" })
                    ]
                  }
                ),
                linkedAskId ? /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`, onClick: () => onJumpItem(linkedAskId), children: [
                  /* @__PURE__ */ a3(Icon, { name: "inbox", size: 13 }),
                  /* @__PURE__ */ a3("span", { children: "\u5173\u8054\u95EE\u9898" })
                ] }) : null,
                /* @__PURE__ */ a3("span", { class: "mx-[2px] h-4 w-px bg-hairline", "aria-hidden": "true" }),
                /* @__PURE__ */ a3(
                  "button",
                  {
                    type: "button",
                    class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`,
                    disabled: terminal.state !== "live" || actions.interrupting,
                    "aria-label": "\u6E29\u548C\u4E2D\u65AD\u5F53\u524D\u8F6E\u6B21\uFF08Agent \u53D1 Esc\uFF0C\u666E\u901A\u8FDB\u7A0B\u53D1 Ctrl+C\uFF0C\u4E0D\u7ED3\u675F\u8FDB\u7A0B\uFF09",
                    title: "\u6E29\u548C\u4E2D\u65AD\u5F53\u524D\u8F6E\u6B21\uFF08Agent \u53D1 Esc\uFF0C\u666E\u901A\u8FDB\u7A0B\u53D1 Ctrl+C\uFF0C\u4E0D\u7ED3\u675F\u8FDB\u7A0B\uFF09",
                    onClick: () => void actions.interrupt(),
                    children: [
                      /* @__PURE__ */ a3(Icon, { name: "pause", size: 13 }),
                      /* @__PURE__ */ a3("span", { children: "\u4E2D\u65AD" })
                    ]
                  }
                ),
                /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DANGER_SUBTLE}`, disabled: terminal.state !== "live", title: "\u5411\u7EC8\u7AEF\u53D1\u9001 SIGTERM", onClick: onKill, children: [
                  /* @__PURE__ */ a3(Icon, { name: "stop", size: 13 }),
                  /* @__PURE__ */ a3("span", { children: "kill" })
                ] }),
                /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DANGER_SUBTLE}`, title: "\u6E05\u7406\u6B64\u7EC8\u7AEF\u8BB0\u5F55", onClick: onRm, children: [
                  /* @__PURE__ */ a3(Icon, { name: "trash", size: 13 }),
                  /* @__PURE__ */ a3("span", { children: "rm" })
                ] })
              ] })
            ] }),
            labels.length ? /* @__PURE__ */ a3("div", { class: "flex flex-wrap gap-x-[14px] gap-y-1.5 border-b border-hairline bg-surface px-5 py-[9px] text-[11.5px]", children: labels.map(([key, value]) => /* @__PURE__ */ a3("span", { class: "inline-flex items-baseline gap-1 font-mono tabular-nums", children: [
              /* @__PURE__ */ a3("span", { class: "text-muted after:content-[':']", children: key }),
              /* @__PURE__ */ a3("span", { class: "font-medium text-ink", children: value })
            ] }, key)) }) : null,
            /* @__PURE__ */ a3("div", { class: "flex min-h-0 flex-1 flex-col", children: [
              /* @__PURE__ */ a3(TerminalViewport, { terminal, session, hidden: pane === "summary" }),
              pane === "summary" ? /* @__PURE__ */ a3(
                TranscriptPanel,
                {
                  transcript: transcriptState.transcript,
                  loading: transcriptState.loading,
                  error: transcriptState.error,
                  onRefresh: transcriptState.refresh
                }
              ) : null
            ] })
          ]
        }
      )
    ] });
  }

  // src/board-ui/app/ui/TopStrip.tsx
  var SCOPE_TRACK = "relative h-[17px] w-[30px] rounded-pill bg-line-strong transition-[background-color] duration-150 ease-out after:absolute after:top-[2px] after:left-[2px] after:h-[13px] after:w-[13px] after:rounded-full after:bg-white after:shadow-[0_1px_2px_rgba(15,23,42,0.2)] after:transition-transform after:duration-150 after:ease-out peer-checked:bg-ink-secondary peer-checked:after:translate-x-[13px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";
  function TopStrip({
    activeWorkspaceLabel,
    listHeading,
    showKanban,
    sseConnected,
    scopeAll,
    onScopeAllChange,
    onToggleKanban
  }) {
    return /* @__PURE__ */ a3("header", { class: "flex h-[52px] min-w-0 shrink-0 items-center justify-between gap-[14px] border-b border-hairline bg-surface px-[22px] max-[820px]:h-auto max-[820px]:min-h-[52px] max-[820px]:flex-wrap max-[820px]:px-[14px] max-[820px]:py-2", children: [
      /* @__PURE__ */ a3("div", { class: "flex min-w-0 items-baseline gap-2.5", children: [
        /* @__PURE__ */ a3("span", { class: "text-[14px] font-semibold text-ink", children: activeWorkspaceLabel }),
        /* @__PURE__ */ a3("span", { class: "text-[12.5px] text-muted", children: showKanban ? "\u8FD0\u884C\u7EC8\u7AEF" : listHeading })
      ] }),
      /* @__PURE__ */ a3("div", { class: "flex shrink-0 items-center gap-4 max-[820px]:gap-2.5", children: [
        /* @__PURE__ */ a3(
          "span",
          {
            class: `inline-flex items-center gap-1.5 text-[12px] text-muted${sseConnected ? "" : " font-medium"}`,
            title: sseConnected ? "SSE \u5B9E\u65F6\u8FDE\u63A5\u6B63\u5E38" : "SSE \u65AD\u7EBF\u91CD\u8FDE\u4E2D",
            children: [
              /* @__PURE__ */ a3(Dot, { tone: sseConnected ? "ok pulse" : "idle" }),
              /* @__PURE__ */ a3("span", { children: sseConnected ? "\u5B9E\u65F6" : "\u91CD\u8FDE\u4E2D" })
            ]
          }
        ),
        /* @__PURE__ */ a3("label", { class: "inline-flex cursor-pointer items-center gap-[7px] text-[12.5px] text-ink-secondary select-none", title: "\u5207\u6362\u4EC5\u5F53\u524D\u5DE5\u4F5C\u533A\u6216\u672C\u673A\u5168\u90E8 hc \u7EC8\u7AEF", children: [
          /* @__PURE__ */ a3(
            "input",
            {
              type: "checkbox",
              class: "peer absolute h-px w-px opacity-0",
              checked: scopeAll,
              onChange: (event) => onScopeAllChange(event.currentTarget.checked)
            }
          ),
          /* @__PURE__ */ a3("span", { class: SCOPE_TRACK, "aria-hidden": "true" }),
          /* @__PURE__ */ a3("span", { children: "\u5168\u90E8 hc" })
        ] }),
        /* @__PURE__ */ a3("button", { type: "button", class: `${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`, onClick: onToggleKanban, children: showKanban ? /* @__PURE__ */ a3($, { children: [
          /* @__PURE__ */ a3(Icon, { name: "inbox", size: 13 }),
          /* @__PURE__ */ a3("span", { children: "\u6536\u4EF6\u7BB1" })
        ] }) : /* @__PURE__ */ a3($, { children: [
          /* @__PURE__ */ a3(Icon, { name: "kanban", size: 13 }),
          /* @__PURE__ */ a3("span", { children: "\u7EC8\u7AEF\u770B\u677F" })
        ] }) })
      ] })
    ] });
  }

  // src/board-ui/app/App.tsx
  function App() {
    const [selectedWorkspace, setSelectedWorkspace] = s2("all");
    const [scopeAll, setScopeAll] = s2(false);
    const [view, setView] = s2("inbox");
    const [lastInboxView, setLastInboxView] = s2("inbox");
    const [kanbanMode, setKanbanMode] = s2("tree");
    const [collapsedTreeIds, setCollapsedTreeIds] = s2(() => /* @__PURE__ */ new Set());
    const [finishedExpanded, setFinishedExpanded] = s2(false);
    const [selectedKey, setSelectedKey] = s2(null);
    const [selectedArtifactKey, setSelectedArtifactKey] = s2(null);
    const [anchorId, setAnchorId] = s2(null);
    const [selectedTerminalId, setSelectedTerminalId] = s2(null);
    const [forwardTargets, setForwardTargets] = s2({});
    const [toast, setToast] = s2(null);
    const [clockNow, setClockNow] = s2(() => Date.now());
    const toastCounter = _2(0);
    const selectedTerminalRef = _2(null);
    const jumpRef = _2(() => void 0);
    const jumpArtifactRef = _2(() => false);
    const hashAppliedRef = _2(null);
    const artifactHashAppliedRef = _2(null);
    const artifactsRef = _2([]);
    selectedTerminalRef.current = selectedTerminalId;
    const showToast = (message, kind = "ok") => {
      toastCounter.current += 1;
      setToast({ id: toastCounter.current, message, kind });
    };
    const reportApiError = (error) => {
      showToast(error instanceof Error ? error.message : String(error), "error");
    };
    const stream = useBoardStream({ onError: reportApiError, onReset: () => setAnchorId(null) });
    const {
      hostHome,
      workspaces,
      items,
      terminals,
      terminalsAvailable,
      artifacts,
      sseConnected,
      lifecycle,
      beginLocalMutation,
      updateItemLocal,
      refreshTerminals,
      refreshArtifacts
    } = stream;
    artifactsRef.current = artifacts;
    const drafts = useBoardDrafts();
    const filePreview = useFilePreview({ onError: reportApiError });
    const { splitFile, splitFileRef, openFile, closeFile } = filePreview;
    y2(() => {
      if (!toast) return;
      const timer = setTimeout(() => setToast(null), 3200);
      return () => clearTimeout(timer);
    }, [toast]);
    y2(() => {
      const counting = lifecycle.autoShutdown && lifecycle.activeSessions === 0 && Boolean(lifecycle.shutdownAt);
      if (!counting) return;
      setClockNow(Date.now());
      const timer = setInterval(() => setClockNow(Date.now()), 500);
      return () => clearInterval(timer);
    }, [lifecycle.autoShutdown, lifecycle.activeSessions, lifecycle.shutdownAt]);
    const openTerminal = (idOrName) => {
      if (!idOrName) return;
      const terminal = terminals.find((entry) => entry.address === idOrName || entry.name === idOrName);
      if (!terminal) {
        showToast(`\u7EC8\u7AEF ${idOrName} \u5DF2\u9000\u51FA\u6216\u4E0D\u5728\u5F53\u524D\u5217\u8868\u4E2D`, "error");
        return;
      }
      setSelectedTerminalId(terminal.address);
    };
    const submitItem = async (item) => {
      const key = itemKey(item);
      const { answers, errors } = validateAskAnswers(item.fields ?? [], drafts.getDraft(key));
      if (Object.keys(errors).length > 0) {
        drafts.setErrors(key, errors);
        showToast("\u8BF7\u5148\u8865\u5168\u8868\u5355\u4E2D\u7684\u5FC5\u586B\u5B57\u6BB5", "error");
        return;
      }
      drafts.setErrors(key, null);
      beginLocalMutation();
      try {
        const data = await submitBoardItem(item.home, item.id, answers);
        drafts.clearDraft(key);
        if (data?.item) updateItemLocal(data.item);
        showToast("\u5DF2\u4FDD\u5B58\u7B54\u6848\u5E76\u5F00\u59CB\u6295\u9012");
      } catch (error) {
        reportApiError(error);
      }
    };
    const deliverItem = async (item, replyTo) => {
      beginLocalMutation();
      try {
        const data = await deliverBoardItem(item.home, item.id, replyTo);
        if (data?.item) updateItemLocal(data.item);
        showToast(replyTo ? `\u5DF2\u8F6C\u53D1\u81F3 ${replyTo}` : "\u5DF2\u91CD\u65B0\u6295\u9012");
      } catch (error) {
        reportApiError(error);
      }
    };
    const removeArtifact = async (artifact) => {
      beginLocalMutation();
      try {
        await requestRemoveArtifact(artifact.home, artifact.id);
        await refreshArtifacts();
        setSelectedArtifactKey((current) => current === artifactKey(artifact) ? null : current);
        showToast(`\u5DF2\u79FB\u9664\u5236\u54C1\u767B\u8BB0\uFF08\u6E90\u6587\u4EF6\u4FDD\u7559\uFF09: ${artifact.title}`);
      } catch (error) {
        reportApiError(error);
      }
    };
    const killTerminal = async (address) => {
      beginLocalMutation();
      try {
        await requestKillTerminal(address);
        showToast(`\u5DF2\u53D1\u9001 kill: ${address}`);
        await refreshTerminals();
      } catch (error) {
        reportApiError(error);
      }
    };
    const rmTerminal = async (address) => {
      beginLocalMutation();
      try {
        await requestRmTerminal(address);
        showToast(`\u5DF2\u6E05\u7406\u7EC8\u7AEF\u8BB0\u5F55 ${address}`);
        setSelectedTerminalId(null);
        await refreshTerminals();
      } catch (error) {
        reportApiError(error);
      }
    };
    const buckets = selectInboxBuckets(items, selectedWorkspace, view);
    const listItems = buckets.list;
    const selected = view === "kanban" ? null : listItems.find((item) => itemKey(item) === selectedKey) ?? listItems[0] ?? null;
    const selectedKeyActual = selected ? itemKey(selected) : null;
    const visibleTerminals = filterVisibleTerminals(terminals, selectedWorkspace, scopeAll);
    const attentionTerms = visibleTerminals.filter((terminal) => terminal.group === "needs_attention");
    const selectedTerminal = selectedTerminalId ? terminals.find((terminal) => terminal.address === selectedTerminalId) ?? null : null;
    const linkedAskFor = (terminal) => {
      const match = items.find((item) => {
        if (item.status !== "open" && item.delivery?.status !== "delivery_failed") return false;
        const target = item.replyTo ?? item.delivery?.target;
        return target === terminal.address || terminal.name !== null && target === terminal.name;
      });
      return match ? match.id : null;
    };
    const selectView = (next) => {
      setView(next);
      setLastInboxView(next);
      closeFile();
      setAnchorId(null);
    };
    const jumpToItem = (itemId) => {
      const item = items.find((entry) => entry.id === itemId);
      if (!item) {
        showToast(`\u672A\u627E\u5230\u95EE\u9898 ${itemId}`, "error");
        return;
      }
      const nextView = viewForItem(item);
      setSelectedWorkspace("all");
      closeFile();
      setView(nextView);
      setLastInboxView(nextView);
      setSelectedKey(itemKey(item));
      setAnchorId(itemId);
      hashAppliedRef.current = itemId;
      if (parseHashItem() !== itemId) {
        try {
          window.location.hash = `item=${encodeURIComponent(itemId)}`;
        } catch {
        }
      }
      showToast(`\u5DF2\u76F4\u8FBE\u95EE\u9898 #item=${itemId}`);
      setTimeout(() => {
        const key = itemKey(item).replace(/["\\]/g, "\\$&");
        const card = document.querySelector(`[data-item-key="${key}"]`);
        if (card && "scrollIntoView" in card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 40);
    };
    jumpRef.current = jumpToItem;
    const jumpToArtifact = (artifactId) => {
      const artifact = artifactsRef.current.find((entry) => entry.id === artifactId && entry.home === hostHome) ?? artifactsRef.current.find((entry) => entry.id === artifactId);
      if (!artifact) return false;
      setSelectedWorkspace("all");
      closeFile();
      setAnchorId(null);
      setView("artifacts");
      setSelectedArtifactKey(artifactKey(artifact));
      artifactHashAppliedRef.current = artifactId;
      if (parseHashArtifact() !== artifactId) {
        try {
          window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${artifactHash(artifactId)}`);
        } catch {
          try {
            window.location.hash = `artifact=${encodeURIComponent(artifactId)}`;
          } catch {
          }
        }
      }
      return true;
    };
    jumpArtifactRef.current = jumpToArtifact;
    const selectArtifact = (artifact) => {
      closeFile();
      setAnchorId(null);
      setView("artifacts");
      setSelectedArtifactKey(artifactKey(artifact));
      artifactHashAppliedRef.current = artifact.id;
      if (parseHashArtifact() !== artifact.id) {
        try {
          window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${artifactHash(artifact.id)}`);
        } catch {
          try {
            window.location.hash = `artifact=${encodeURIComponent(artifact.id)}`;
          } catch {
          }
        }
      }
    };
    y2(() => {
      const handleHash = () => {
        const artifactId = parseHashArtifact();
        if (artifactId) {
          if (artifactHashAppliedRef.current !== artifactId && jumpArtifactRef.current(artifactId)) return;
        }
        const id = parseHashItem();
        if (!id) {
          hashAppliedRef.current = null;
          return;
        }
        if (hashAppliedRef.current === id) return;
        hashAppliedRef.current = id;
        jumpRef.current(id);
      };
      window.addEventListener("hashchange", handleHash);
      return () => window.removeEventListener("hashchange", handleHash);
    }, []);
    y2(() => {
      const artifactId = parseHashArtifact();
      if (!artifactId || artifactHashAppliedRef.current === artifactId) return;
      if (!artifacts.some((entry) => entry.id === artifactId)) return;
      jumpArtifactRef.current(artifactId);
    }, [artifacts]);
    y2(() => {
      const id = parseHashItem();
      if (!id || !items.some((item) => item.id === id)) return;
      if (hashAppliedRef.current === id) return;
      hashAppliedRef.current = id;
      jumpRef.current(id);
    }, [items]);
    const liveRef = _2({ view, listItems, selectedKeyActual });
    liveRef.current = { view, listItems, selectedKeyActual };
    y2(() => {
      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          if (selectedTerminalRef.current) {
            setSelectedTerminalId(null);
            return;
          }
          if (splitFileRef.current) {
            closeFile();
            return;
          }
        }
        const target = event.target;
        const tag = target?.tagName?.toLowerCase() ?? "";
        const typing = tag === "input" || tag === "textarea" || tag === "select" || Boolean(target?.isContentEditable);
        if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
        const current = liveRef.current;
        if (current.view === "kanban" || current.view === "artifacts") return;
        if (event.key === "j" || event.key === "k") {
          const list = current.listItems;
          if (!list.length) return;
          let index = list.findIndex((item) => itemKey(item) === current.selectedKeyActual);
          if (index < 0) index = 0;
          const nextIndex = event.key === "j" ? Math.min(list.length - 1, index + 1) : Math.max(0, index - 1);
          setSelectedKey(itemKey(list[nextIndex]));
          closeFile();
          setAnchorId(null);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, []);
    const activeWorkspaceLabel = selectedWorkspace === "all" ? "\u5168\u90E8\u5DE5\u4F5C\u533A" : baseName(selectedWorkspace);
    const showKanban = view === "kanban";
    const listHeading = view === "artifacts" ? "\u5236\u54C1" : buckets.heading;
    const selectSidebarView = (next) => {
      if (next === "kanban") return;
      if (next === "artifacts") {
        setView("artifacts");
        closeFile();
        setAnchorId(null);
        return;
      }
      selectView(next);
    };
    const toggleKanban = () => {
      if (view === "kanban") {
        setView(lastInboxView);
      } else {
        if (view !== "artifacts") setLastInboxView(view);
        setView("kanban");
      }
      closeFile();
      setAnchorId(null);
    };
    const toggleTreeCollapsed = (address) => {
      setCollapsedTreeIds((prev) => {
        const next = new Set(prev);
        if (next.has(address)) next.delete(address);
        else next.add(address);
        return next;
      });
    };
    return /* @__PURE__ */ a3("div", { class: "grid h-screen grid-cols-[214px_minmax(0,1fr)] overflow-hidden max-[1180px]:grid-cols-[196px_minmax(0,1fr)] max-[820px]:h-auto max-[820px]:min-h-screen max-[820px]:grid-cols-[minmax(0,1fr)] max-[820px]:overflow-visible", children: [
      /* @__PURE__ */ a3(
        Sidebar,
        {
          lifecycle,
          clockNow,
          view,
          counts: {
            inbox: buckets.inbox.length,
            failed: buckets.failed.length,
            archived: buckets.archived.length,
            filtered: buckets.filtered.length,
            artifacts: artifacts.length
          },
          selectedWorkspace,
          workspaces,
          hostHome,
          attentionTerms,
          onSelectView: selectSidebarView,
          onSelectWorkspace: setSelectedWorkspace,
          onOpenTerminal: openTerminal
        }
      ),
      /* @__PURE__ */ a3("main", { class: "flex min-h-0 min-w-0 flex-col bg-canvas", children: [
        /* @__PURE__ */ a3(
          TopStrip,
          {
            activeWorkspaceLabel,
            listHeading,
            showKanban,
            sseConnected,
            scopeAll,
            onScopeAllChange: (next) => {
              setScopeAll(next);
              showToast(next ? "\u5DF2\u5C55\u5F00\u672C\u673A\u5168\u90E8 hc \u7EC8\u7AEF\uFF08\u542B\u5916\u90E8\u5DE5\u4F5C\u533A\uFF09" : "\u5DF2\u5207\u56DE\u4EC5\u663E\u793A\u5DF2\u6CE8\u518C\u5DE5\u4F5C\u533A\u7EC8\u7AEF");
            },
            onToggleKanban: toggleKanban
          }
        ),
        showKanban ? /* @__PURE__ */ a3(
          TerminalKanban,
          {
            visibleTerminals,
            terminalsAvailable,
            kanbanMode,
            onKanbanModeChange: setKanbanMode,
            selectedTerminalId,
            linkedAskFor,
            collapsedTreeIds,
            onToggleTree: toggleTreeCollapsed,
            finishedExpanded,
            onToggleFinished: () => setFinishedExpanded((value) => !value),
            onOpenTerminal: openTerminal,
            onJumpItem: jumpToItem
          }
        ) : view === "artifacts" ? /* @__PURE__ */ a3(
          ArtifactsWorkspace,
          {
            artifacts,
            selectedWorkspace,
            workspaces,
            selectedArtifactKey,
            onSelectArtifact: selectArtifact,
            onSelectWorkspace: setSelectedWorkspace,
            onRemoveArtifact: removeArtifact,
            onToast: showToast
          }
        ) : /* @__PURE__ */ a3(
          InboxWorkspace,
          {
            listHeading,
            artifacts,
            listItems,
            selected,
            selectedKey: selectedKeyActual,
            anchorId,
            splitFile,
            drafts: drafts.getDraft,
            errors: drafts.getErrors,
            forwardTargets,
            visibleTerminals,
            onSelectItem: (key) => {
              setSelectedKey(key);
              setAnchorId(null);
              closeFile();
            },
            onCloseFile: closeFile,
            onOpenFile: openFile,
            onDraftText: drafts.setDraftText,
            onDraftValue: drafts.setDraftValue,
            onSubmit: submitItem,
            onDeliver: deliverItem,
            onForwardTargetChange: (key, target) => setForwardTargets((prev) => ({ ...prev, [key]: target })),
            onOpenTerminal: openTerminal,
            onToast: showToast
          }
        )
      ] }),
      selectedTerminal ? /* @__PURE__ */ a3(
        TerminalDrawer,
        {
          terminal: selectedTerminal,
          linkedAskId: linkedAskFor(selectedTerminal),
          onClose: () => setSelectedTerminalId(null),
          onKill: () => void killTerminal(selectedTerminal.address),
          onRm: () => void rmTerminal(selectedTerminal.address),
          onJumpItem: (id) => {
            setSelectedTerminalId(null);
            jumpToItem(id);
          },
          onToast: (message) => showToast(message)
        },
        selectedTerminal.address
      ) : null,
      /* @__PURE__ */ a3(Toast, { toast })
    ] });
  }

  // src/board-ui/main.tsx
  var root = document.getElementById("app-root");
  if (root) J(/* @__PURE__ */ a3(App, {}), root);
})();
