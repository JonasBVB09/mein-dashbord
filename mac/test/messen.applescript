use framework "Foundation"
use scripting additions
property aus : ""
property t0 : 0
on uhr()
	return (current application's NSProcessInfo's processInfo()'s systemUptime()) as real
end uhr
on los()
	set t0 to my uhr()
end los
on fertig(n, z)
	set aus to aus & n & ": " & (((my uhr()) - t0) * 1000 as integer) & " ms, " & z & linefeed
end fertig
tell application "Mail"
	with timeout of 60 seconds
		set b to missing value
		repeat with a in accounts
			try
				set c to mailbox "INBOX" of a
				if (count of messages of c) > 10000 then set b to c
			end try
		end repeat
		my los()
		set n to count of messages of b
		my fertig("anzahl", n)
		repeat with v from 1 to 14
			my los()
			try
				if v = 1 then
					set x to id of message 1 of b
					my fertig("id erste", 1)
				else if v = 2 then
					set x to id of messages 1 thru 5 of b
					my fertig("id 1-5", count of x)
				else if v = 3 then
					set x to id of messages 1 thru 20 of b
					my fertig("id 1-20", count of x)
				else if v = 4 then
					set L to messages 1 thru 20 of b
					my fertig("verweise 1-20", count of L)
				else if v = 5 then
					set x to subject of item 1 of L
					my fertig("betreff ueber verweis 1", 1)
				else if v = 6 then
					set x to subject of item 15 of L
					my fertig("betreff ueber verweis 15", 1)
				else if v = 7 then
					set x to length of (all headers of item 2 of L)
					my fertig("kopf ueber verweis", 1)
				else if v = 8 then
					set x to properties of message 1 of b
					my fertig("alle eigenschaften erste", 1)
				else if v = 9 then
					set x to properties of messages 1 thru 5 of b
					my fertig("alle eigenschaften 1-5", count of x)
				else if v = 10 then
					set d to (current date) - 3 * days
					set W to (messages of b whose date received > d)
					my fertig("verweise 3 Tage", count of W)
				else if v = 11 then
					set x to subject of (messages of b whose date received > d)
					my fertig("betreff 3 Tage", count of x)
				else if v = 12 then
					set x to subject of (messages of inbox whose date received > d)
					my fertig("betreff 3 Tage, alle Eingaenge", count of x)
				else if v = 13 then
					set x to subject of messages 1 thru 5 of inbox
					my fertig("betreff 1-5, alle Eingaenge", count of x)
				else if v = 14 then
					set x to id of every message of b
					my fertig("id aller", count of x)
				end if
			on error e number z
				my fertig("versuch " & v & " Fehler " & z, 0)
			end try
		end repeat
	end timeout
end tell
return aus
