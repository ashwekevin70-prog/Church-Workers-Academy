// The Pastor's name on a Church's own website. The wording follows real Church websites; the names here are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {findPastor, pageLines} from '../lib/pastorname.js';
const who = (html, church = '') => findPastor([{url: 'https://c.org/', lines: pageLines(html, s => s.replace(/&amp;/g, '&'))}], church).pastor;
test('the name is found when it stands beside the title', () => {
  const ok = [
    ['<h2>Meet Our Pastor</h2><h3>Pastor George Mensah</h3><p>Senior Pastor</p><p>Pastor George Mensah is the founder and Senior Pastor of Leaders Chapel, a Church in Kokoben.</p>', 'Pastor George Mensah', 'Leaders Chapel'],
    ['<p>Meet Our Pastor Pastor Nathaniel Olatunji is the senior pastor of New Insight Baptist Church, Lagos.</p>', 'Pastor Nathaniel Olatunji', 'New Insight Baptist Church'],
    ['<h2>Meet Our Pastor</h2><span>Senior Pastor &amp; Evangelist</span><div>Senior Pastor &amp; Evangelist</div><h3>Asst. Bishop Moses Kamau</h3>', 'Bishop Moses Kamau'],
    ['<p>A word from our General Overseer</p><h4>Pastor Joseph Ade</h4><p>General Overseer</p><h4>Pastor James Bello</h4><p>Resident Pastor, BICC Lagos, Nigeria</p>', 'Pastor James Bello', 'BICC Lagos'],
    ['<h1>REV. SOLOMON ADEWALE PhD JP</h1><p>Senior Pastor, Trinity Baptist Church, Ilora</p>', 'Rev. Solomon Adewale', 'Trinity Baptist Church'],
    ['<p>Pastor Carol Nansubuga has been the lead pastor of Mavuno 360 since 2017.</p>', 'Pastor Carol Nansubuga', 'Mavuno 360'],
    ['<p>Parish Priest: Rev. Fr. Peter Okoro</p>', 'Rev. Peter Okoro'], ['<li>Lead Pastor: John Smith</li><li>Youth Pastor: Mary Jones</li>', 'Pastor John Smith'], ['<p>John A. Smith, Senior Pastor</p>', 'Pastor John A. Smith'], ['<p>Our vicar is Jane O’Brien</p>', 'Rev. Jane O’Brien']
  ]; for (const [h, want, church] of ok) assert.equal(who(h, church), want, h);
});
test('no name is given when it could be the wrong person', () => {
  const no = [
    ['<h3>Senior Pastor &amp; General Overseer, RCCG Global</h3><p>Pastor Enoch Adewole</p>', 'RCCG Mount Zion'], ['<h3>Bishop Paul Ojo</h3><p>General Overseer</p>'], ['<p>Before this he served as the Senior Pastor John Smith knew well.</p>'],
    ['<p>Pastor Sam Doe, Senior Pastor of Hilltop Assembly, will be our speaker.</p>', 'River Church'], ['<p>Our former Senior Pastor, Rev. Mark Dada</p>'], ['<h3>John Smith</h3><p>Senior Pastor</p><h3>Mary Jones</h3><p>Associate Pastor</p>'],
    ['<p>John Smith, Senior Pastor</p><p>Mary Smith, Senior Pastor</p>'], ['<h3>Senior Pastor</h3><h3>Contact Us</h3><p>Sunday Service</p>'], ['<p>Pastor Stephen is our Senior Pastor</p>'], ['<p>Meet the Senior Pastor’s wife, Ada Obi</p>'], ['<p>Resident Pastor - Ikeja Lagos</p>'], ['<p>Resident Pastor, BICC Lagos</p>'], ['<h3>Quick Links</h3><p>Senior Pastor</p><p>Daily Devotional</p>'], ['<h3>Senior Pastor</h3><h4>John Smith</h4>'], ['<nav><a>Senior Pastor</a><a>John Smith</a></nav>']
  ]; for (const [h, church] of no) assert.equal(who(h, church), '', h);
});
