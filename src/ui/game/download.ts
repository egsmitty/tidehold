/** Hands the player a JSON file. Returns its name, for the message that follows. */
export const downloadJson = (name: string, text: string): string => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[^\w-]+/g, '-')}.json`;
  link.click();
  // The browser reads the address after this returns, so it can't be released at once.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return link.download;
};
