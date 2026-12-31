/**
 * For fields that take only lowercase letters, numbers and hyphens (page address, shortcode), on every key.
 * A hyphen at the end stays: the next letter is still to come. Cutting it off there made "about-us" impossible to
 * type, it became "aboutus". The end is tidied when the field is left or saved.
 */
function addressWhileTyping(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "");
}

module.exports = { addressWhileTyping };
