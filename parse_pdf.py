import fitz

doc = fitz.open("City-List.pdf")
page = doc[1] # Page 2

blocks = page.get_text("dict")["blocks"]

for block in blocks:
    if "lines" in block:
        for line in block["lines"]:
            for span in line["spans"]:
                text = span["text"].strip()
                if not text: continue
                color = span["color"]
                size = span["size"]
                font = span["font"]
                print(f"Text: {text[:20]:<20} | Color: {color:<8} | Size: {size:.1f} | Font: {font}")

