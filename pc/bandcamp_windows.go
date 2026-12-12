package main

// Страница Bandcamp открывается в обычном браузере Windows.
func bcOpenURL(u string) error {
	return hidden("rundll32", "url.dll,FileProtocolHandler", u).Start()
}
